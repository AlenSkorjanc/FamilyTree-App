package com.familytree.service

import com.familytree.domain.FamilyTree
import com.familytree.domain.FamilyTreePublicLink
import com.familytree.domain.FamilyTreeUserAccess
import com.familytree.domain.TreeVisibility
import com.familytree.dto.TreeMemberResponse
import com.familytree.dto.TreePermission
import com.familytree.dto.TreePublicLinkInput
import com.familytree.dto.TreePublicLinkResponse
import com.familytree.dto.TreeSharingRequest
import com.familytree.dto.TreeSharingResponse
import com.familytree.exception.BusinessRuleException
import com.familytree.repository.AppUserRepository
import com.familytree.repository.FamilyTreeRepository
import com.familytree.repository.FamilyTreePublicLinkRepository
import com.familytree.repository.FamilyTreeUserAccessRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID

@Service
class TreeSharingService(
    private val treeService: TreeService,
    private val treeRepository: FamilyTreeRepository,
    private val linkRepository: FamilyTreePublicLinkRepository,
    private val accessRepository: FamilyTreeUserAccessRepository,
    private val userRepository: AppUserRepository,
    private val authService: AuthService,
) {
    @Transactional(readOnly = true)
    fun get(treeId: UUID): TreeSharingResponse {
        val tree = treeService.requireOwnedTree(treeId)
        if (tree.ownerUserId == null) throw BusinessRuleException("Sign in before sharing a family tree")
        return response(tree)
    }

    @Transactional
    fun update(treeId: UUID, request: TreeSharingRequest): TreeSharingResponse {
        treeService.requireOwnedTree(treeId)
        treeService.lockForAncestryMutation(treeId)
        val tree = treeService.requireOwnedTree(treeId)
        val ownerId = tree.ownerUserId ?: throw BusinessRuleException("Sign in before sharing a family tree")
        accessRepository.deleteByTreeId(treeId)
        // Flush deletions before inserting grants for the same tree and user.
        accessRepository.flush()
        val existing = linkRepository.findByTreeIdOrderByCreatedAtAscIdAsc(treeId)
        if (request.publicLinks != null) {
            val current = existing.map { TreePublicLinkInput(it.id, if (it.canEdit) TreePermission.EDIT else TreePermission.VIEW, it.enabled) }.toSet()
            if (request.publicLinkSnapshot != null && request.publicLinkSnapshot != current) {
                throw BusinessRuleException("The sharing links changed. Reopen sharing settings and try again.", "SHARING_LINKS_CHANGED")
            }
            replaceLinks(treeId, existing, request.publicLinks)
        } else {
            val first = existing.firstOrNull()
            if (request.publicPermission == null) {
                first?.let(linkRepository::delete)
            } else {
                saveLink(treeId, first, request.publicPermission, first?.enabled ?: true)
            }
        }
        request.members
            .map { member ->
                val user = userRepository.findByNormalizedEmail(authService.normalizeEmail(member.email))
                    ?: throw BusinessRuleException("No account exists for ${member.email}")
                user to member.permission
            }
            .distinctBy { it.first.id }
            .forEach { (user, permission) ->
                if (user.id == ownerId) throw BusinessRuleException("The owner already has access")
                accessRepository.save(FamilyTreeUserAccess(treeId = treeId, userId = user.id, canEdit = permission == TreePermission.EDIT))
            }
        return updateVisibility(tree)
    }

    @Transactional
    fun createPublicLink(treeId: UUID): TreePublicLinkResponse {
        treeService.requireOwnedTree(treeId)
        treeService.lockForAncestryMutation(treeId)
        val tree = treeService.requireOwnedTree(treeId)
        if (tree.ownerUserId == null) throw BusinessRuleException("Sign in before sharing a family tree")
        val link = saveLink(treeId, null, TreePermission.VIEW, true)
        tree.visibility = TreeVisibility.PUBLIC
        tree.updatedAt = Instant.now()
        return link.toResponse()
    }

    @Transactional
    fun deletePublicLink(treeId: UUID): TreeSharingResponse {
        treeService.requireOwnedTree(treeId)
        treeService.lockForAncestryMutation(treeId)
        val tree = treeService.requireOwnedTree(treeId)
        if (tree.ownerUserId == null) throw BusinessRuleException("Sign in before sharing a family tree")
        linkRepository.findByTreeIdOrderByCreatedAtAscIdAsc(treeId).firstOrNull()?.let(linkRepository::delete)
        return updateVisibility(tree)
    }

    private fun replaceLinks(treeId: UUID, existing: List<FamilyTreePublicLink>, requests: List<TreePublicLinkInput>) {
        val byId = existing.associateBy { it.id }
        val requestedIds = requests.mapNotNull { it.id }
        val retained = requestedIds.toSet()
        if (requestedIds.size != retained.size || !byId.keys.containsAll(retained)) {
            throw BusinessRuleException("The sharing links changed. Reopen sharing settings and try again.", "SHARING_LINKS_CHANGED")
        }
        linkRepository.deleteAll(existing.filter { it.id !in retained })
        requests.forEach { saveLink(treeId, byId[it.id], it.permission, it.enabled) }
    }

    private fun saveLink(treeId: UUID, existing: FamilyTreePublicLink?, permission: TreePermission, enabled: Boolean): FamilyTreePublicLink {
        val link = existing ?: FamilyTreePublicLink(treeId = treeId)
        link.canEdit = permission == TreePermission.EDIT
        link.enabled = enabled
        return linkRepository.save(link)
    }

    private fun updateVisibility(tree: FamilyTree): TreeSharingResponse {
        val links = linkRepository.findByTreeIdOrderByCreatedAtAscIdAsc(tree.id)
        val grants = accessRepository.findByTreeIdOrderByCreatedAt(tree.id)
        tree.visibility = when {
            links.any { it.enabled } -> TreeVisibility.PUBLIC
            grants.isNotEmpty() -> TreeVisibility.RESTRICTED
            else -> TreeVisibility.PRIVATE
        }
        tree.updatedAt = Instant.now()
        treeRepository.save(tree)
        return response(tree, links)
    }

    private fun response(tree: FamilyTree, links: List<FamilyTreePublicLink> = linkRepository.findByTreeIdOrderByCreatedAtAscIdAsc(tree.id)): TreeSharingResponse {
        val members = accessRepository.findByTreeIdOrderByCreatedAt(tree.id).mapNotNull { access ->
            userRepository.findById(access.userId).orElse(null)?.let {
                TreeMemberResponse(it.id, it.email, it.displayName, if (access.canEdit) TreePermission.EDIT else TreePermission.VIEW)
            }
        }
        val publicLinks = links.map { it.toResponse() }
        val first = publicLinks.firstOrNull()
        return TreeSharingResponse(tree.visibility, first?.id, first?.permission, members, publicLinks)
    }

    private fun FamilyTreePublicLink.toResponse() = TreePublicLinkResponse(id, if (canEdit) TreePermission.EDIT else TreePermission.VIEW, enabled)
}
