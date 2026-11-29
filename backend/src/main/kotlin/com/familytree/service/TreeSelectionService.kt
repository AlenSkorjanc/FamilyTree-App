package com.familytree.service

import com.familytree.dto.CreateTreeFromSelectionRequest
import com.familytree.dto.CreateTreeRequest
import com.familytree.dto.TreeResponse
import com.familytree.repository.PersonRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

@Service
class TreeSelectionService(
    private val trees: TreeService,
    private val people: PersonRepository,
    private val persons: PersonService,
    private val relationships: RelationshipService,
) {
    @Transactional
    fun createFromSelection(source: UUID, request: CreateTreeFromSelectionRequest): TreeResponse {
        trees.requireOwnedTree(source)
        trees.lockForAncestryMutation(source)
        val owner = trees.requireOwnedTree(source)
        persons.lockSelectedPeople(source, request.personIds)
        val destination = trees.create(CreateTreeRequest(request.name), owner.guestOwnerId)
        check(people.addMemberships(source, destination.id, request.personIds) == request.personIds.size)
        relationships.seedNewTree(source, destination.id, request.personIds)
        if (request.removeFromSource) people.removeMemberships(source, request.personIds)
        return destination
    }
}
