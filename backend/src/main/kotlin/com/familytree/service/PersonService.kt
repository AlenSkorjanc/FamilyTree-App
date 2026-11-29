package com.familytree.service

import com.familytree.domain.Person
import com.familytree.domain.RelationshipType
import com.familytree.dto.PersonRequest
import com.familytree.dto.PersonResponse
import com.familytree.exception.BusinessRuleException
import com.familytree.exception.ConflictException
import com.familytree.exception.NotFoundException
import com.familytree.mapper.toResponse
import com.familytree.repository.ParentChildRelationshipRepository
import com.familytree.repository.PersonRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

@Service
class PersonService(
    private val treeService: TreeService,
    private val people: PersonRepository,
    private val parentChildren: ParentChildRelationshipRepository,
) {
    @Transactional
    fun create(treeId: UUID, request: PersonRequest): PersonResponse {
        treeService.requireEditableTree(treeId)
        validateDates(request)
        val person = people.saveAndFlush(Person().applyRequest(request))
        people.addMembership(treeId, person.id)
        return person.toResponse(treeId)
    }

    @Transactional(readOnly = true)
    fun list(treeId: UUID, search: String?): List<PersonResponse> {
        treeService.requireReadableTree(treeId)
        val matches = if (search.isNullOrBlank()) people.findByTreeIdOrderByFirstNameAscLastNameAsc(treeId) else people.search(treeId, search.trim())
        return matches.map { it.toResponse(treeId) }
    }

    @Transactional(readOnly = true)
    fun get(treeId: UUID, personId: UUID): PersonResponse = requireReadablePerson(treeId, personId).toResponse(treeId)

    @Transactional
    fun update(treeId: UUID, personId: UUID, request: PersonRequest): PersonResponse {
        treeService.requireEditableTree(treeId)
        if (people.findByIdAndTreeId(personId, treeId) == null) throw NotFoundException("Person was not found in this tree", "PERSON_NOT_IN_TREE")
        val memberships = people.membershipTreeIds(personId).toSet()
        requireSharedPersonOwnership(memberships)
        memberships.sorted().forEach(treeService::lockForAncestryMutation)
        val person = requirePersonForUpdate(treeId, personId)
        val lockedMemberships = people.membershipTreeIds(personId).toSet()
        if (!memberships.containsAll(lockedMemberships)) {
            throw ConflictException("Tree membership changed. Try saving again.", "MEMBERSHIP_CHANGED")
        }
        requireSharedPersonOwnership(lockedMemberships)
        validateDates(request)
        validateBiologicalRelationships(personId, request.birthDate)
        person.applyRequest(request)
        person.updatedAt = Instant.now()
        return people.save(person).toResponse(treeId)
    }

    @Transactional
    fun delete(treeId: UUID, personId: UUID) {
        deleteSelection(treeId, setOf(personId))
    }

    @Transactional
    fun deleteSelection(treeId: UUID, personIds: Set<UUID>) {
        treeService.requireEditableTree(treeId)
        treeService.lockForAncestryMutation(treeId)
        lockSelectedPeople(treeId, personIds)
        people.removeMemberships(treeId, personIds)
    }

    internal fun lockSelectedPeople(treeId: UUID, personIds: Set<UUID>) {
        if (personIds.isEmpty()) throw BusinessRuleException("Select at least one person")
        if (people.lockMembers(treeId, personIds).size != personIds.size) {
            throw NotFoundException("A selected person was not found in this tree", "PERSON_NOT_IN_TREE")
        }
    }

    fun requirePerson(treeId: UUID, personId: UUID): Person {
        treeService.requireEditableTree(treeId)
        return people.findByIdAndTreeId(personId, treeId)
            ?: throw NotFoundException("Person $personId was not found in tree $treeId", "PERSON_NOT_IN_TREE")
    }

    fun requirePersonForUpdate(treeId: UUID, personId: UUID): Person = people.findByIdAndTreeIdForUpdate(personId, treeId)
        ?: throw NotFoundException("Person $personId was not found in family tree $treeId", "PERSON_NOT_IN_TREE")

    private fun requireSharedPersonOwnership(memberships: Set<UUID>) {
        if (memberships.size > 1 && !treeService.ownedTreeIds().containsAll(memberships)) {
            throw BusinessRuleException("Only the owner of every linked tree can edit this person's shared data", "SHARED_PERSON_EDIT_REQUIRES_OWNER")
        }
    }

    private fun requireReadablePerson(treeId: UUID, personId: UUID): Person {
        treeService.requireReadableTree(treeId)
        return people.findByIdAndTreeId(personId, treeId)
            ?: throw NotFoundException("Person $personId was not found in tree $treeId", "PERSON_NOT_IN_TREE")
    }

    private fun validateDates(request: PersonRequest) {
        if (request.birthDate != null && request.deathDate != null && request.deathDate.isBefore(request.birthDate)) {
            throw BusinessRuleException("Death date cannot be before birth date", "INVALID_PERSON_DATES")
        }
    }

    private fun validateBiologicalRelationships(personId: UUID, proposedBirthDate: LocalDate?) {
        if (proposedBirthDate == null) return
        val biologicalRelationships = parentChildren.findByPersonAndType(personId, RelationshipType.BIOLOGICAL)
        val relativeIds = biologicalRelationships.map { if (it.parentId == personId) it.childId else it.parentId }.toSet()
        val relatives = people.findAllById(relativeIds).associateBy { it.id }
        val contradiction = biologicalRelationships.any { relationship ->
            val relativeId = if (relationship.parentId == personId) relationship.childId else relationship.parentId
            val relativeBirthDate = relatives[relativeId]?.birthDate ?: return@any false
            if (relationship.parentId == personId) proposedBirthDate.isAfter(relativeBirthDate)
            else relativeBirthDate.isAfter(proposedBirthDate)
        }
        if (contradiction) {
            throw BusinessRuleException(
                "This birth date contradicts an existing biological parent-child relationship",
                "INVALID_BIOLOGICAL_PARENT_DATES",
            )
        }
    }

    private fun Person.applyRequest(request: PersonRequest) = apply {
        firstName = request.firstName.trim()
        middleName = request.middleName.clean()
        lastName = request.lastName.clean()
        maidenName = request.maidenName.clean()
        gender = request.gender.clean()
        birthDate = request.birthDate
        deathDate = request.deathDate
        birthPlace = request.birthPlace.clean()
        deathPlace = request.deathPlace.clean()
        notes = request.notes.clean()
        photoUrl = request.photoUrl.clean()
    }

    private fun String?.clean(): String? = this?.trim()?.takeIf { it.isNotEmpty() }
}
