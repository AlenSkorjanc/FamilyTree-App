package com.familytree.repository

import com.familytree.domain.FamilyTree
import com.familytree.domain.ParentChildRelationship
import com.familytree.domain.Partnership
import com.familytree.domain.Person
import com.familytree.domain.AppUser
import com.familytree.domain.IdentityProvider
import com.familytree.domain.RefreshToken
import com.familytree.domain.UserIdentity
import com.familytree.domain.FamilyTreeUserAccess
import com.familytree.domain.AccountActionToken
import com.familytree.domain.AccountTokenType
import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.util.UUID

interface FamilyTreeRepository : JpaRepository<FamilyTree, UUID> {
    fun findByOwnerUserIdOrderByCreatedAt(ownerUserId: UUID): List<FamilyTree>
    fun findByIdAndOwnerUserId(id: UUID, ownerUserId: UUID): FamilyTree?
    fun findByGuestOwnerIdOrderByCreatedAt(guestOwnerId: UUID): List<FamilyTree>
    fun findByIdAndGuestOwnerId(id: UUID, guestOwnerId: UUID): FamilyTree?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from FamilyTree t where t.id = :id")
    fun findByIdForUpdate(@Param("id") id: UUID): FamilyTree?
}

interface FamilyTreeUserAccessRepository : JpaRepository<FamilyTreeUserAccess, UUID> {
    fun findByTreeIdOrderByCreatedAt(treeId: UUID): List<FamilyTreeUserAccess>
    fun findByUserId(userId: UUID): List<FamilyTreeUserAccess>
    fun findByTreeIdAndUserId(treeId: UUID, userId: UUID): FamilyTreeUserAccess?
    fun deleteByTreeId(treeId: UUID)
}

interface AppUserRepository : JpaRepository<AppUser, UUID> {
    fun findByNormalizedEmail(normalizedEmail: String): AppUser?
    fun existsByNormalizedEmail(normalizedEmail: String): Boolean
}

interface FamilyTreePublicLinkRepository : JpaRepository<com.familytree.domain.FamilyTreePublicLink, UUID> {
    fun findByTreeIdOrderByCreatedAtAscIdAsc(treeId: UUID): List<com.familytree.domain.FamilyTreePublicLink>
    fun findByIdAndTreeId(id: UUID, treeId: UUID): com.familytree.domain.FamilyTreePublicLink?
}

interface AccountActionTokenRepository : JpaRepository<AccountActionToken, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    fun findByTokenHash(tokenHash: String): AccountActionToken?
    fun deleteByUserIdAndTokenType(userId: UUID, tokenType: AccountTokenType)
}

interface UserIdentityRepository : JpaRepository<UserIdentity, UUID> {
    fun findByProviderAndProviderUserId(provider: IdentityProvider, providerUserId: String): UserIdentity?
}

interface RefreshTokenRepository : JpaRepository<RefreshToken, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    fun findByTokenHash(tokenHash: String): RefreshToken?

    @Modifying
    @Query("update RefreshToken r set r.revokedAt = :revokedAt where r.familyId = :familyId and r.revokedAt is null")
    fun revokeFamily(@Param("familyId") familyId: UUID, @Param("revokedAt") revokedAt: java.time.Instant): Int

    @Modifying
    @Query("update RefreshToken r set r.revokedAt = :revokedAt where r.userId = :userId and r.revokedAt is null")
    fun revokeAllForUser(@Param("userId") userId: UUID, @Param("revokedAt") revokedAt: java.time.Instant): Int
}

interface PersonRepository : JpaRepository<Person, UUID> {
    @Query(value = "select p.* from people p join family_tree_people m on m.person_id = p.id where m.tree_id = :treeId order by p.first_name, p.last_name, p.id", nativeQuery = true)
    fun findByTreeIdOrderByFirstNameAscLastNameAsc(treeId: UUID): List<Person>

    @Query(value = "select p.* from people p join family_tree_people m on m.person_id = p.id where m.tree_id = :treeId and p.id = :id", nativeQuery = true)
    fun findByIdAndTreeId(id: UUID, treeId: UUID): Person?

    @Query(value = "select p.* from people p join family_tree_people m on m.person_id = p.id where m.tree_id = :treeId and p.id = :id for update of p", nativeQuery = true)
    fun findByIdAndTreeIdForUpdate(@Param("id") id: UUID, @Param("treeId") treeId: UUID): Person?

    @Query(value = """
        select p.id from people p join family_tree_people m on m.person_id = p.id
        where m.tree_id = :treeId and p.id in (:personIds)
        order by p.id for update of p
    """, nativeQuery = true)
    fun lockMembers(treeId: UUID, personIds: Collection<UUID>): List<UUID>

    @Query(value = """
        select p.* from people p join family_tree_people m on m.person_id = p.id where m.tree_id = :treeId and (
          lower(p.first_name) like lower(concat('%', :search, '%')) or
          lower(coalesce(p.middle_name, '')) like lower(concat('%', :search, '%')) or
          lower(coalesce(p.last_name, '')) like lower(concat('%', :search, '%')) or
          lower(coalesce(p.maiden_name, '')) like lower(concat('%', :search, '%'))
        ) order by p.first_name, p.last_name, p.id
    """, nativeQuery = true)
    fun search(@Param("treeId") treeId: UUID, @Param("search") search: String): List<Person>

    @Modifying(flushAutomatically = true)
    @Query(value = "insert into family_tree_people (tree_id, person_id) values (:treeId, :personId)", nativeQuery = true)
    fun addMembership(treeId: UUID, personId: UUID)

    @Modifying(flushAutomatically = true)
    @Query(value = "insert into family_tree_people (tree_id, person_id) select :destination, person_id from family_tree_people where tree_id = :source and person_id in (:personIds)", nativeQuery = true)
    fun addMemberships(source: UUID, destination: UUID, personIds: Collection<UUID>): Int

    @Modifying
    @Query(value = "delete from family_tree_people where tree_id = :treeId and person_id in (:personIds)", nativeQuery = true)
    fun removeMemberships(treeId: UUID, personIds: Collection<UUID>): Int

    @Query(value = "select tree_id from family_tree_people where person_id = :personId order by tree_id", nativeQuery = true)
    fun membershipTreeIds(personId: UUID): List<UUID>

    @Query(value = "select person_id from family_tree_people where tree_id = :treeId", nativeQuery = true)
    fun memberIds(treeId: UUID): List<UUID>

}

interface ParentChildRelationshipRepository : JpaRepository<ParentChildRelationship, UUID> {
    fun findByTreeId(treeId: UUID): List<ParentChildRelationship>
    fun findByIdAndTreeId(id: UUID, treeId: UUID): ParentChildRelationship?
    fun findByTreeIdAndParentIdAndChildId(treeId: UUID, parentId: UUID, childId: UUID): ParentChildRelationship?
    fun existsByTreeIdAndParentIdAndChildId(treeId: UUID, parentId: UUID, childId: UUID): Boolean
    fun countByTreeIdAndChildId(treeId: UUID, childId: UUID): Long
    fun existsByTreeId(treeId: UUID): Boolean

    @Modifying
    @Query(value = """
        insert into parent_child_relationships (id, tree_id, parent_id, child_id, relationship_type, created_at)
        select gen_random_uuid(), :destination, parent_id, child_id, relationship_type, created_at
        from parent_child_relationships
        where tree_id = :source and parent_id in (:personIds) and child_id in (:personIds)
    """, nativeQuery = true)
    fun copyForNewTree(source: UUID, destination: UUID, personIds: Collection<UUID>): Int

    @Query("select r from ParentChildRelationship r where r.treeId = :treeId and (r.parentId = :personId or r.childId = :personId)")
    fun findForPerson(@Param("treeId") treeId: UUID, @Param("personId") personId: UUID): List<ParentChildRelationship>

    @Query("select r from ParentChildRelationship r where (r.parentId = :personId or r.childId = :personId) and r.relationshipType = :type")
    fun findByPersonAndType(personId: UUID, type: com.familytree.domain.RelationshipType): List<ParentChildRelationship>

    @Query(value = """
        select distinct incoming.child_id as "personId", t.id as "treeId", t.name as "treeName"
        from parent_child_relationships incoming
        join family_tree_people here on here.person_id = incoming.child_id and here.tree_id = :treeId
        join family_trees t on t.id = incoming.tree_id
        where incoming.tree_id in (:otherTreeIds)
          and not exists (
            select 1 from parent_child_relationships local
            where local.tree_id = :treeId and local.child_id = incoming.child_id and local.parent_id = incoming.parent_id
          )
        order by "treeName", "treeId", "personId"
    """, nativeQuery = true)
    fun findOtherAncestry(treeId: UUID, otherTreeIds: Collection<UUID>): List<OtherAncestry>

    @Query(
        value = """
            WITH RECURSIVE descendants(person_id) AS (
                SELECT relationship.child_id
                FROM parent_child_relationships relationship
                WHERE relationship.tree_id = :treeId
                  AND relationship.parent_id = :proposedChildId
                UNION
                SELECT relationship.child_id
                FROM parent_child_relationships relationship
                JOIN descendants ON relationship.parent_id = descendants.person_id
                WHERE relationship.tree_id = :treeId
            )
            SELECT EXISTS (
                SELECT 1 FROM descendants WHERE person_id = :proposedParentId
            )
        """,
        nativeQuery = true,
    )
    fun wouldCreateCycle(
        @Param("treeId") treeId: UUID,
        @Param("proposedParentId") proposedParentId: UUID,
        @Param("proposedChildId") proposedChildId: UUID,
    ): Boolean

    @Modifying
    @Query("delete from ParentChildRelationship r where r.treeId = :treeId and (r.parentId = :personId or r.childId = :personId)")
    fun deleteForPerson(@Param("treeId") treeId: UUID, @Param("personId") personId: UUID)
}

interface OtherAncestry {
    val personId: UUID
    val treeId: UUID
    val treeName: String
}

interface PartnershipRepository : JpaRepository<Partnership, UUID> {
    fun findByTreeId(treeId: UUID): List<Partnership>
    fun findByIdAndTreeId(id: UUID, treeId: UUID): Partnership?
    fun findByTreeIdAndPerson1IdAndPerson2Id(treeId: UUID, person1Id: UUID, person2Id: UUID): List<Partnership>
    fun existsByTreeId(treeId: UUID): Boolean

    @Modifying
    @Query(value = """
        insert into partnerships (id, tree_id, person_1_id, person_2_id, partnership_type, start_date, end_date, created_at, is_current)
        select gen_random_uuid(), :destination, person_1_id, person_2_id, partnership_type, start_date, end_date, created_at, is_current
        from partnerships
        where tree_id = :source and person_1_id in (:personIds) and person_2_id in (:personIds)
    """, nativeQuery = true)
    fun copyForNewTree(source: UUID, destination: UUID, personIds: Collection<UUID>): Int

    @Query("select p from Partnership p where p.treeId = :treeId and (p.person1Id = :personId or p.person2Id = :personId)")
    fun findForPerson(@Param("treeId") treeId: UUID, @Param("personId") personId: UUID): List<Partnership>

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Partnership p where p.treeId = :treeId and (p.person1Id in :personIds or p.person2Id in :personIds)")
    fun findForPeopleForUpdate(@Param("treeId") treeId: UUID, @Param("personIds") personIds: Collection<UUID>): List<Partnership>

    @Modifying
    @Query("delete from Partnership p where p.treeId = :treeId and (p.person1Id = :personId or p.person2Id = :personId)")
    fun deleteForPerson(@Param("treeId") treeId: UUID, @Param("personId") personId: UUID)
}
