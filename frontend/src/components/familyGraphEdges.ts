import type { FamilyGraph, ParentChildRelationship, Partnership, UUID } from '../types'
import type { VisualGraphOccurrences } from './familyGraphOccurrences'

export interface SharedFamilyChild {
  childId: UUID
  relationships: [ParentChildRelationship, ParentChildRelationship]
}

export interface SharedParentFamily {
  partnership: Partnership
  children: SharedFamilyChild[]
}

export function partnershipPresentation(partnerships: Partnership[]) {
  const counts = new Map<UUID, number>()
  for (const { person1Id, person2Id } of partnerships) {
    counts.set(person1Id, (counts.get(person1Id) ?? 0) + 1)
    counts.set(person2Id, (counts.get(person2Id) ?? 0) + 1)
  }
  return new Map(partnerships.map((partnership) => {
    const solePair = counts.get(partnership.person1Id) === 1 && counts.get(partnership.person2Id) === 1
    const ongoingCouple = solePair && partnership.endDate == null
      && (partnership.partnershipType === 'PARTNERSHIP' || partnership.partnershipType === 'MARRIAGE')
    return [partnership.id, {
      showLabel: partnership.isCurrent || solePair,
      currentOnCanvas: partnership.isCurrent || ongoingCouple,
    }]
  }))
}

export function displayFamilyGraph(graph: FamilyGraph, visual: VisualGraphOccurrences) {
  const partnerships = [...graph.partnerships]
  const endpoints = new Map(visual.partnershipEndpoints)
  const parentsByChild = new Map<UUID, ParentChildRelationship[]>()
  const pairKey = (first: UUID, second: UUID) => [first, second].sort().join(':')
  const knownPairs = new Set(partnerships.map(({ person1Id, person2Id }) => pairKey(person1Id, person2Id)))
  graph.parentChildRelationships.forEach((relation) => {
    const parents = parentsByChild.get(relation.childId) ?? []
    parents.push(relation)
    parentsByChild.set(relation.childId, parents)
  })
  parentsByChild.forEach((parents) => {
    if (parents.length !== 2) return
    const [first, second] = parents.map((relation) => relation.parentId).sort()
    const key = pairKey(first, second)
    if (knownPairs.has(key) || visual.ranks.get(first) !== visual.ranks.get(second)) return
    // A co-parent bar groups the visible branches without saving a partnership.
    const id = `coparent:${key}`
    knownPairs.add(key)
    endpoints.set(id, { sourceId: first, targetId: second })
    partnerships.push({
      id, treeId: graph.tree.id, person1Id: first, person2Id: second, partnershipType: 'OTHER',
      isCurrent: false, startDate: null, endDate: null, createdAt: '',
    })
  })
  return { graph: { ...graph, partnerships }, endpoints }
}

export function sharedParentFamilies(
  graph: FamilyGraph,
  partnershipEndpoints?: Map<UUID, { sourceId: string; targetId: string }>,
): SharedParentFamily[] {
  const relationshipsByParent = new Map<UUID, ParentChildRelationship[]>()
  ;[...graph.parentChildRelationships].sort((first, second) => first.id.localeCompare(second.id)).forEach((relationship) => {
    relationshipsByParent.set(relationship.parentId, [...(relationshipsByParent.get(relationship.parentId) ?? []), relationship])
  })
  const claimedRelationshipIds = new Set<UUID>()

  return [...graph.partnerships].sort((first, second) =>
    Number(second.isCurrent) - Number(first.isCurrent) || first.id.localeCompare(second.id)).flatMap((partnership) => {
    const endpoints = partnershipEndpoints?.get(partnership.id)
    if (partnershipEndpoints && (endpoints?.sourceId !== partnership.person1Id || endpoints.targetId !== partnership.person2Id)) return []
    const secondParentRelationships = new Map(
      (relationshipsByParent.get(partnership.person2Id) ?? []).map((relationship) => [relationship.childId, relationship]),
    )
    const children = (relationshipsByParent.get(partnership.person1Id) ?? []).flatMap<SharedFamilyChild>((firstRelationship) => {
      const secondRelationship = secondParentRelationships.get(firstRelationship.childId)
      if (!secondRelationship || claimedRelationshipIds.has(firstRelationship.id) || claimedRelationshipIds.has(secondRelationship.id)) return []
      claimedRelationshipIds.add(firstRelationship.id)
      claimedRelationshipIds.add(secondRelationship.id)
      return [{ childId: firstRelationship.childId, relationships: [firstRelationship, secondRelationship] }]
    })
    return children.length ? [{ partnership, children }] : []
  })
}

export function sharedFamilyEdgeId(partnershipId: UUID, childId: UUID) {
  return `family-${partnershipId}:${childId}`
}

export function sharedFamilyTrunkEdgeId(partnershipId: UUID) {
  return `family-trunk-${partnershipId}`
}
