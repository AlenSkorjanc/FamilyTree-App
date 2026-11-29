package com.familytree.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

enum class RelationshipType { BIOLOGICAL, ADOPTIVE, STEP, OTHER }
enum class PartnershipType { MARRIAGE, PARTNERSHIP, OTHER }
enum class IdentityProvider { GOOGLE, FACEBOOK }
enum class AccountTokenType { EMAIL_VERIFICATION, PASSWORD_RESET, PASSWORD_CHANGE }
enum class TreeVisibility { PRIVATE, RESTRICTED, PUBLIC }

@Entity
@Table(name = "family_trees")
class FamilyTree(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "owner_user_id") var ownerUserId: UUID? = null,
    @Column(name = "guest_owner_id") var guestOwnerId: UUID? = null,
    @Column(nullable = false, length = 200) var name: String = "",
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20) var visibility: TreeVisibility = TreeVisibility.PRIVATE,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = Instant.now(),
)

@Entity
@Table(name = "family_tree_public_links")
class FamilyTreePublicLink(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "tree_id", nullable = false) var treeId: UUID = UUID.randomUUID(),
    @Column(name = "can_edit", nullable = false) var canEdit: Boolean = false,
    @Column(nullable = false) var enabled: Boolean = true,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
)

@Entity
@Table(name = "family_tree_user_access")
class FamilyTreeUserAccess(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "tree_id", nullable = false) var treeId: UUID = UUID.randomUUID(),
    @Column(name = "user_id", nullable = false) var userId: UUID = UUID.randomUUID(),
    @Column(name = "can_edit", nullable = false) var canEdit: Boolean = false,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
)

@Entity
@Table(name = "app_user")
class AppUser(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(nullable = false, length = 320) var email: String = "",
    @Column(name = "normalized_email", nullable = false, length = 320, unique = true) var normalizedEmail: String = "",
    @Column(name = "password_hash", length = 255) var passwordHash: String? = null,
    @Column(name = "email_verified", nullable = false) var emailVerified: Boolean = true,
    @Column(name = "first_name", length = 120) var firstName: String? = null,
    @Column(name = "middle_name", length = 120) var middleName: String? = null,
    @Column(name = "last_name", length = 120) var lastName: String? = null,
    @Column(name = "maiden_name", length = 120) var maidenName: String? = null,
    @Column(length = 50) var gender: String? = null,
    @Column(name = "birth_date") var birthDate: LocalDate? = null,
    @Column(name = "death_date") var deathDate: LocalDate? = null,
    @Column(name = "birth_place", length = 250) var birthPlace: String? = null,
    @Column(name = "death_place", length = 250) var deathPlace: String? = null,
    @Column(columnDefinition = "TEXT") var notes: String? = null,
    @Column(name = "display_name", length = 250) var displayName: String? = null,
    @Column(name = "profile_picture_url", length = 2000) var profilePictureUrl: String? = null,
    @Column(nullable = false) var enabled: Boolean = true,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = Instant.now(),
)

@Entity
@Table(name = "account_action_token")
class AccountActionToken(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "user_id", nullable = false) var userId: UUID = UUID.randomUUID(),
    @Enumerated(EnumType.STRING)
    @Column(name = "token_type", nullable = false, length = 30) var tokenType: AccountTokenType = AccountTokenType.EMAIL_VERIFICATION,
    @Column(name = "token_hash", nullable = false, length = 64, unique = true) var tokenHash: String = "",
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
    @Column(name = "expires_at", nullable = false) var expiresAt: Instant = Instant.now(),
    @Column(name = "used_at") var usedAt: Instant? = null,
)

@Entity
@Table(name = "user_identity")
class UserIdentity(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "user_id", nullable = false) var userId: UUID = UUID.randomUUID(),
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30) var provider: IdentityProvider = IdentityProvider.GOOGLE,
    @Column(name = "provider_user_id", nullable = false, length = 255) var providerUserId: String = "",
    @Column(name = "provider_email", length = 320) var providerEmail: String? = null,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = Instant.now(),
)

@Entity
@Table(name = "refresh_token")
class RefreshToken(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "user_id", nullable = false) var userId: UUID = UUID.randomUUID(),
    @Column(name = "token_hash", nullable = false, length = 64, unique = true) var tokenHash: String = "",
    @Column(name = "family_id", nullable = false) var familyId: UUID = UUID.randomUUID(),
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
    @Column(name = "expires_at", nullable = false) var expiresAt: Instant = Instant.now(),
    @Column(name = "revoked_at") var revokedAt: Instant? = null,
    @Column(name = "replaced_by_token_id") var replacedByTokenId: UUID? = null,
    @Column(name = "user_agent", length = 500) var userAgent: String? = null,
    @Column(name = "ip_address", length = 64) var ipAddress: String? = null,
)

@Entity
@Table(name = "people")
class Person(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "first_name", nullable = false, length = 120) var firstName: String = "",
    @Column(name = "middle_name", length = 120) var middleName: String? = null,
    @Column(name = "last_name", length = 120) var lastName: String? = null,
    @Column(name = "maiden_name", length = 120) var maidenName: String? = null,
    @Column(length = 50) var gender: String? = null,
    @Column(name = "birth_date") var birthDate: LocalDate? = null,
    @Column(name = "death_date") var deathDate: LocalDate? = null,
    @Column(name = "birth_place", length = 250) var birthPlace: String? = null,
    @Column(name = "death_place", length = 250) var deathPlace: String? = null,
    @Column(columnDefinition = "TEXT") var notes: String? = null,
    @Column(name = "photo_url", length = 2000) var photoUrl: String? = null,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = Instant.now(),
)

@Entity
@Table(name = "parent_child_relationships")
class ParentChildRelationship(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "tree_id", nullable = false) var treeId: UUID = UUID.randomUUID(),
    @Column(name = "parent_id", nullable = false) var parentId: UUID = UUID.randomUUID(),
    @Column(name = "child_id", nullable = false) var childId: UUID = UUID.randomUUID(),
    @Enumerated(EnumType.STRING)
    @Column(name = "relationship_type", nullable = false, length = 30)
    var relationshipType: RelationshipType = RelationshipType.BIOLOGICAL,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
)

@Entity
@Table(name = "partnerships")
class Partnership(
    @Id var id: UUID = UUID.randomUUID(),
    @Column(name = "tree_id", nullable = false) var treeId: UUID = UUID.randomUUID(),
    @Column(name = "person_1_id", nullable = false) var person1Id: UUID = UUID.randomUUID(),
    @Column(name = "person_2_id", nullable = false) var person2Id: UUID = UUID.randomUUID(),
    @Enumerated(EnumType.STRING)
    @Column(name = "partnership_type", nullable = false, length = 30)
    var partnershipType: PartnershipType = PartnershipType.PARTNERSHIP,
    @Column(name = "start_date") var startDate: LocalDate? = null,
    @Column(name = "end_date") var endDate: LocalDate? = null,
    @Column(name = "is_current", nullable = false) var isCurrent: Boolean = false,
    @Column(name = "created_at", nullable = false) var createdAt: Instant = Instant.now(),
)
