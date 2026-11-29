package com.familytree.service

import com.familytree.domain.ParentChildRelationship
import com.familytree.domain.Partnership
import com.familytree.dto.CreateParentTreeRequest
import com.familytree.dto.CreateTreeRequest
import com.familytree.dto.ParentChildRequest
import com.familytree.dto.TreeAccess
import com.familytree.dto.TreeResponse
import com.familytree.exception.BusinessRuleException
import com.familytree.exception.NotFoundException
import com.familytree.repository.ParentChildRelationshipRepository
import com.familytree.repository.PartnershipRepository
import com.familytree.repository.PersonRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

@Service
class ParentTreeService(
    private val trees: TreeService,
    private val people: PersonRepository,
    private val persons: PersonService,
    private val relationships: RelationshipService,
    private val parentChildren: ParentChildRelationshipRepository,
    private val partnerships: PartnershipRepository,
) {
    @Transactional(readOnly = true)
    fun destinations(source: UUID, personId: UUID): List<TreeResponse> {
        trees.requireOwnedTree(source)
        val memberships = people.membershipTreeIds(personId).toSet()
        if (source !in memberships) throw NotFoundException("Person was not found in this tree", "PERSON_NOT_IN_TREE")
        return trees.list().filter { it.id != source && it.id in memberships && it.access != TreeAccess.VIEWER }
    }

    @Transactional
    fun move(source: UUID, personId: UUID, destination: UUID) {
        if (destinations(source, personId).none { it.id == destination }) {
            throw NotFoundException("Destination tree was not found for this person", "PARENT_BRANCH_DESTINATION_UNAVAILABLE")
        }
        listOf(source, destination).sorted().forEach(trees::lockForAncestryMutation)
        if (destinations(source, personId).none { it.id == destination }) {
            throw NotFoundException("Destination tree was not found for this person", "PARENT_BRANCH_DESTINATION_UNAVAILABLE")
        }
        val sourceMembers = people.memberIds(source).toSet()
        val ancestry = parentChildren.findByTreeId(source)
        val partners = partnerships.findByTreeId(source)
        val ancestors = ancestorsOf(personId, ancestry)
        if (ancestors.isEmpty()) throw BusinessRuleException("This person has no parent branch to move", "NO_PARENT_BRANCH")
        val members = ancestors + personId
        val missing = members - people.memberIds(destination).toSet()
        if (missing.isNotEmpty()) check(people.addMemberships(source, destination, missing) == missing.size)
        relationships.mergeParentBranch(
            destination,
            ancestry.filter { it.parentId in members && it.childId in members },
            partners.filter { it.person1Id in ancestors && it.person2Id in ancestors },
        )
        detachBranch(personId, source, sourceMembers, ancestors, ancestry, partners)
    }

    @Transactional
    fun create(source: UUID, personId: UUID, request: CreateParentTreeRequest): TreeResponse {
        trees.requireOwnedTree(source)
        trees.lockForAncestryMutation(source)
        val owner = trees.requireOwnedTree(source)
        val sourceMembers = people.memberIds(source).toSet()
        if (personId !in sourceMembers) throw NotFoundException("Person was not found in this tree", "PERSON_NOT_IN_TREE")
        val requestedParentId = request.existingParentId
        if (requestedParentId != null && request.parent != null) {
            throw BusinessRuleException("Choose one way to add the parent")
        }
        if (request.seedOnly && (request.parent != null || requestedParentId != null)) {
            throw BusinessRuleException("Add the parent after opening the new tree")
        }
        if (requestedParentId != null) {
            if (requestedParentId !in sourceMembers) throw NotFoundException("Parent was not found in this tree", "PERSON_NOT_IN_TREE")
            if (requestedParentId == personId) throw BusinessRuleException("A person cannot be their own parent", "SELF_PARENT_RELATIONSHIP")
            if (parentChildren.wouldCreateCycle(source, requestedParentId, personId)) {
                throw BusinessRuleException("This relationship would create a cycle in the family ancestry", "ANCESTRY_CYCLE")
            }
        }
        val sourceAncestry = parentChildren.findByTreeId(source)
        val sourcePartnerships = partnerships.findByTreeId(source)
        val immediateFamily = immediateFamily(personId, sourceAncestry, sourcePartnerships)
        val moving = !request.seedOnly && request.parent == null && requestedParentId == null
        val ancestors = if (moving) ancestorsOf(personId, sourceAncestry) else emptySet()
        if (moving && ancestors.isEmpty()) throw BusinessRuleException("This person has no parent branch to move", "NO_PARENT_BRANCH")
        val members = immediateFamily + ancestors + listOfNotNull(requestedParentId)
        val destination = trees.create(CreateTreeRequest(request.name), owner.guestOwnerId)
        check(people.addMemberships(source, destination.id, members) == members.size)
        relationships.seedNewTree(source, destination.id, members)

        if (moving) {
            detachBranch(personId, source, sourceMembers, ancestors, sourceAncestry, sourcePartnerships)
        } else {
            val parentId = requestedParentId ?: request.parent?.let { persons.create(destination.id, it).id }
            if (parentId != null && !parentChildren.existsByTreeIdAndParentIdAndChildId(destination.id, parentId, personId)) {
                relationships.createParentChild(destination.id, ParentChildRequest(parentId, personId, request.relationshipType))
            }
        }
        return destination
    }

    private fun detachBranch(
        personId: UUID, source: UUID, members: Set<UUID>, ancestors: Set<UUID>,
        ancestry: List<ParentChildRelationship>, partners: List<Partnership>,
    ) {
        val incoming = ancestry.filter { it.childId == personId }
        parentChildren.deleteAllInBatch(incoming)
        val retainedFamily = immediateFamily(personId, ancestry, partners)
        val detached = detachedAncestors(members, ancestors, retainedFamily, ancestry - incoming.toSet(), partners)
        if (detached.isNotEmpty()) people.removeMemberships(source, detached)
    }

    private fun immediateFamily(personId: UUID, ancestry: List<ParentChildRelationship>, partners: List<Partnership>) = buildSet {
        add(personId)
        ancestry.filter { it.parentId == personId }.forEach { add(it.childId) }
        partners.forEach {
            if (it.person1Id == personId) add(it.person2Id)
            if (it.person2Id == personId) add(it.person1Id)
        }
    }

    private fun ancestorsOf(personId: UUID, ancestry: List<ParentChildRelationship>): Set<UUID> {
        val parents = ancestry.groupBy({ it.childId }, { it.parentId })
        val visited = mutableSetOf<UUID>()
        val pending = ArrayDeque(parents[personId].orEmpty())
        while (pending.isNotEmpty()) {
            val parentId = pending.removeFirst()
            if (visited.add(parentId)) pending.addAll(parents[parentId].orEmpty())
        }
        return visited
    }

    private fun detachedAncestors(
        sourceMembers: Set<UUID>,
        ancestors: Set<UUID>,
        immediateFamily: Set<UUID>,
        ancestry: List<ParentChildRelationship>,
        partners: List<Partnership>,
    ): Set<UUID> {
        val adjacent = mutableMapOf<UUID, MutableList<UUID>>()
        fun connect(first: UUID, second: UUID) {
            adjacent.getOrPut(first, ::mutableListOf).add(second)
            adjacent.getOrPut(second, ::mutableListOf).add(first)
        }
        ancestry.forEach { connect(it.parentId, it.childId) }
        partners.forEach { connect(it.person1Id, it.person2Id) }
        val retained = (sourceMembers - ancestors + immediateFamily).toMutableSet()
        val pending = ArrayDeque(retained)
        while (pending.isNotEmpty()) {
            for (relative in adjacent[pending.removeFirst()].orEmpty()) {
                if (retained.add(relative)) pending.addLast(relative)
            }
        }
        return ancestors - retained
    }
}
