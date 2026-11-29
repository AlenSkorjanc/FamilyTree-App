import type { PartnershipType } from '../types'

export const NODE_WIDTH = 174
export const NODE_HEIGHT = 220
export const PARTNER_GAP = 0
export const FORMER_PARTNER_GAP = 34
export const PARTNERSHIP_ROUTE_OFFSET = 24
export const PARTNERSHIP_ROUTE_LEVEL_GAP = 16
const GROUP_GAP = 88
const GENERATION_GAP = 110
const DENSE_CONNECTION_THRESHOLD = 4
const CONNECTION_GAP_STEP = 8
const MAX_CONNECTION_GAP_EXTRA = 80

export interface LayoutPartnership {
  id: string
  person1Id: string
  person2Id: string
  partnershipType: PartnershipType
  isCurrent: boolean
  startDate: string | null
  createdAt: string
}

export function joinsPartnerCards(partnershipType: PartnershipType): boolean {
  return partnershipType === 'PARTNERSHIP' || partnershipType === 'MARRIAGE'
}

export function partnershipRouteY(nodeBottomY: number, routeLevel: number): number {
  return nodeBottomY + PARTNERSHIP_ROUTE_OFFSET + routeLevel * PARTNERSHIP_ROUTE_LEVEL_GAP
}

export function partnershipRouteLevels(
  partnerships: LayoutPartnership[],
  positions: ReadonlyMap<string, { x: number; y: number }>,
): Map<string, number> {
  const levels = new Map<string, number>()
  const tracks = new Map<number, Array<Array<{ left: number; right: number }>>>()
  const spans = partnerships.filter((partnership) => !partnership.isCurrent).flatMap((partnership) => {
    const first = positions.get(partnership.person1Id)
    const second = positions.get(partnership.person2Id)
    if (!first || !second || first.y !== second.y) return []
    return [{ partnership, row: first.y, left: Math.min(first.x, second.x), right: Math.max(first.x, second.x) }]
  }).sort((a, b) => (a.right - a.left) - (b.right - b.left)
    || a.partnership.id.localeCompare(b.partnership.id))

  for (const { partnership, row, left, right } of spans) {
    const rowTracks = tracks.get(row) ?? []
    const occupied = rowTracks.findIndex((track) =>
      track.every((span) => right <= span.left || left >= span.right))
    const level = occupied === -1 ? rowTracks.length : occupied
    if (occupied === -1) rowTracks.push([])
    rowTracks[level].push({ left, right })
    tracks.set(row, rowTracks)
    levels.set(partnership.id, level)
  }
  return levels
}

export function arrangeFamilyTreePositions(
  suggested: Map<string, { x: number; y: number }>,
  personIds: string[],
  parentChildEdges: Array<[string, string]>,
  partnerships: LayoutPartnership[],
  genders: Map<string, string | null> = new Map(),
  birthDates: Map<string, string | null> = new Map(),
  occurrenceRanks?: Map<string, number>,
) {
  const parent = new Map(personIds.map((id) => [id, id]))
  const find = (id: string): string => {
    const direct = parent.get(id) ?? id
    if (direct === id) return id
    const root = find(direct)
    parent.set(id, root)
    return root
  }
  const union = (first: string, second: string) => {
    const firstRoot = find(first)
    const secondRoot = find(second)
    if (firstRoot !== secondRoot) parent.set(secondRoot, firstRoot)
  }
  partnerships.forEach((partnership) => union(partnership.person1Id, partnership.person2Id))
  const partnerNeighbors = new Map<string, Set<string>>()
  partnerships.forEach(({ person1Id: first, person2Id: second }) => {
    partnerNeighbors.set(first, new Set([...(partnerNeighbors.get(first) ?? []), second]))
    partnerNeighbors.set(second, new Set([...(partnerNeighbors.get(second) ?? []), first]))
  })

  const members = new Map<string, string[]>()
  personIds.forEach((id) => {
    const root = find(id)
    members.set(root, [...(members.get(root) ?? []), id])
  })
  const outgoing = new Map<string, Set<string>>()
  const indegree = new Map([...members.keys()].map((root) => [root, 0]))
  parentChildEdges.forEach(([parentId, childId]) => {
    const from = find(parentId)
    const to = find(childId)
    if (from === to || outgoing.get(from)?.has(to)) return
    outgoing.set(from, new Set([...(outgoing.get(from) ?? []), to]))
    indegree.set(to, (indegree.get(to) ?? 0) + 1)
  })

  const derivedRank = new Map([...members.keys()].map((root) => [root, 0]))
  const pending = [...members.keys()].filter((root) => indegree.get(root) === 0)
  for (let index = 0; index < pending.length; index += 1) {
    const root = pending[index]
    for (const child of outgoing.get(root) ?? []) {
      derivedRank.set(child, Math.max(derivedRank.get(child) ?? 0, (derivedRank.get(root) ?? 0) + 1))
      indegree.set(child, (indegree.get(child) ?? 1) - 1)
      if (indegree.get(child) === 0) pending.push(child)
    }
  }
  const rank = occurrenceRanks ? new Map([...members.entries()].map(([root, ids]) => {
    const assignedRanks = [...new Set(ids.map((id) => occurrenceRanks.get(id)).filter((value): value is number => value !== undefined))]
    if (assignedRanks.length !== 1) throw new Error(`Partner group ${root} has incompatible visual ranks: ${assignedRanks.join(', ')}`)
    return [root, assignedRanks[0]]
  })) : derivedRank

  const suggestedX = (root: string) => {
    const group = members.get(root) ?? []
    return group.reduce((sum, id) => sum + (suggested.get(id)?.x ?? 0), 0) / Math.max(group.length, 1)
  }
  const rows = new Map<number, string[]>()
  members.forEach((_, root) => {
    const row = rank.get(root) ?? 0
    rows.set(row, [...(rows.get(row) ?? []), root])
  })

  const parentsByChild = new Map<string, Set<string>>()
  const childrenByParentGroup = new Map<string, Set<string>>()
  parentChildEdges.forEach(([parentId, childId]) => {
    const parentRoot = find(parentId)
    parentsByChild.set(childId, new Set([...(parentsByChild.get(childId) ?? []), parentId]))
    childrenByParentGroup.set(parentRoot, new Set([...(childrenByParentGroup.get(parentRoot) ?? []), childId]))
  })
  const multiPartnerAnchor = (root: string) => [...(members.get(root) ?? [])]
    .filter((id) => (partnerNeighbors.get(id)?.size ?? 0) > 1)
    .sort((first, second) => (partnerNeighbors.get(second)?.size ?? 0) - (partnerNeighbors.get(first)?.size ?? 0) || first.localeCompare(second))[0]
  const partnershipsByPriority = [...partnerships].sort((a, b) =>
    Number(b.isCurrent) - Number(a.isCurrent) || a.id.localeCompare(b.id))
  const relationBetween = (first: string, second: string) => partnershipsByPriority.find((partnership) =>
    (partnership.person1Id === first && partnership.person2Id === second)
    || (partnership.person1Id === second && partnership.person2Id === first))
  const comparePartnerships = (first: LayoutPartnership, second: LayoutPartnership) =>
    compareOptionalDates(first.startDate, second.startDate)
    || first.createdAt.localeCompare(second.createdAt)
    || first.id.localeCompare(second.id)
  const defaultPersonOrder = (first: string, second: string) => {
    const genderDifference = genderOrder(genders.get(first)) - genderOrder(genders.get(second))
    return genderDifference
      || (suggested.get(first)?.x ?? 0) - (suggested.get(second)?.x ?? 0)
      || first.localeCompare(second)
  }
  const orderedGroups = new Map<string, string[]>()
  const orderedGroup = (root: string) => {
    const cached = orderedGroups.get(root)
    if (cached) return cached
    const group = [...(members.get(root) ?? [])]
    const anchor = multiPartnerAnchor(root)
    if (!anchor) {
      const ordered = group.sort(defaultPersonOrder)
      orderedGroups.set(root, ordered)
      return ordered
    }
    const orderedPartners = [...new Set(partnerships
      .filter((partnership) => partnership.person1Id === anchor || partnership.person2Id === anchor)
      .sort((first, second) => Number(second.isCurrent) - Number(first.isCurrent) || comparePartnerships(first, second))
      .map((partnership) => partnership.person1Id === anchor ? partnership.person2Id : partnership.person1Id))]
    const rightPartners = orderedPartners.filter((_, index) => index % 2 === 0)
    const leftPartners = orderedPartners.filter((_, index) => index % 2 === 1).reverse()
    const directPartners = new Set(orderedPartners)
    const extras = group.filter((id) => id !== anchor && !directPartners.has(id)).sort(defaultPersonOrder)
    const ordered = [...leftPartners, anchor, ...rightPartners, ...extras]
    orderedGroups.set(root, ordered)
    return ordered
  }
  const gapBetween = (root: string, first: string, second: string) => {
    const group = orderedGroup(root)
    const relation = relationBetween(first, second)
    if (!relation || !joinsPartnerCards(relation.partnershipType)) return FORMER_PARTNER_GAP
    if (group.length === 2) return PARTNER_GAP
    return relation.isCurrent ? PARTNER_GAP : FORMER_PARTNER_GAP
  }
  const groupWidth = (root: string) => {
    const group = orderedGroup(root)
    return group.reduce((width, id, index) => width + NODE_WIDTH + (index ? gapBetween(root, group[index - 1], id) : 0), 0)
  }
  const centers = new Map<string, number>()
  const offsets = new Map<string, number>()
  const pedigreeCards = new Map<string, string[]>()
  members.forEach((_, root) => {
    const cards = orderedGroup(root)
    pedigreeCards.set(root, cards.filter((id) => parentsByChild.has(id)))
    let left = -groupWidth(root) / 2
    cards.forEach((id, index) => {
      if (index) left += gapBetween(root, cards[index - 1], id)
      offsets.set(id, left + NODE_WIDTH / 2)
      left += NODE_WIDTH
    })
  })
  const pedigreeCard = (root: string) => {
    const cards = pedigreeCards.get(root)
    return cards?.length === 1 ? cards[0] : undefined
  }
  const familyKey = (root: string) => {
    const child = pedigreeCard(root)
    return child ? JSON.stringify([...(parentsByChild.get(child) ?? [])].sort()) : ''
  }
  const personCenter = (personId: string): number | undefined => {
    const root = find(personId)
    const rootCenter = centers.get(root)
    return rootCenter === undefined ? undefined : rootCenter + (offsets.get(personId) ?? 0)
  }
  const parentCenter = (childId: string) => average([...(parentsByChild.get(childId) ?? [])].map(personCenter))
  const fallbackCenter = (root: string) => centers.get(root) ?? suggestedX(root)
  const centerBelowParents = (root: string) => average((pedigreeCards.get(root) ?? []).map((child) => {
    const center = parentCenter(child)
    return center === undefined ? undefined : center - (offsets.get(child) ?? 0)
  })) ?? fallbackCenter(root)
  const centerAboveChildren = (root: string) => average([...(childrenByParentGroup.get(root) ?? [])].map((child) => {
    const center = personCenter(child)
    const parentOffset = average([...(parentsByChild.get(child) ?? [])]
      .filter((parentId) => find(parentId) === root).map((parentId) => offsets.get(parentId)))
    return center === undefined ? undefined : center - (parentOffset ?? 0)
  })) ?? fallbackCenter(root)

  const packRow = (row: number, desired: (root: string) => number, orderBy = desired) => {
    const roots = [...(rows.get(row) ?? [])].sort((first, second) => {
      const positionDifference = orderBy(first) - orderBy(second)
      if (positionDifference) return positionDifference
      const firstFamilyKey = familyKey(first)
      const secondFamilyKey = familyKey(second)
      if (firstFamilyKey !== secondFamilyKey) return firstFamilyKey.localeCompare(secondFamilyKey)
      if (firstFamilyKey) {
        const birthDifference = compareBirthDates(birthDates.get(pedigreeCard(first) ?? ''), birthDates.get(pedigreeCard(second) ?? ''))
        if (birthDifference !== 0) return birthDifference
      }
      return suggestedX(first) - suggestedX(second) || first.localeCompare(second)
    })
    if (!roots.length) return
    const leftEdges: number[] = []
    roots.forEach((root, index) => {
      const preferredLeft = desired(root) - groupWidth(root) / 2
      leftEdges[index] = index === 0 ? preferredLeft : Math.max(preferredLeft, leftEdges[index - 1] + groupWidth(roots[index - 1]) + GROUP_GAP)
    })
    const averageOffset = roots.reduce((sum, root, index) => sum + desired(root) - (leftEdges[index] + groupWidth(root) / 2), 0) / roots.length
    roots.forEach((root, index) => centers.set(root, leftEdges[index] + averageOffset + groupWidth(root) / 2))
    rows.set(row, roots)
  }

  const rowNumbers = [...rows.keys()].sort((first, second) => first - second)
  rowNumbers.forEach((row) => packRow(row, (root) => suggestedX(root)))
  repeat(5, () => {
    rowNumbers.slice(0, -1).reverse().forEach((row) => packRow(row, centerAboveChildren))
    rowNumbers.slice(1).forEach((row) => packRow(row, centerBelowParents, (root) => {
      const child = pedigreeCard(root)
      return (child ? parentCenter(child) : undefined) ?? centerBelowParents(root)
    }))
  })

  const result = new Map<string, { x: number; y: number }>()
  rows.forEach((roots) => roots.forEach((root) => {
    const group = orderedGroup(root)
    const left = (centers.get(root) ?? 0) - groupWidth(root) / 2
    let nextX = left
    group.forEach((id, index) => {
      if (index) nextX += gapBetween(root, group[index - 1], id)
      result.set(id, { x: nextX, y: rank.get(root) ?? 0 })
      nextX += NODE_WIDTH
    })
  }))

  const generationY = new Map<number, number>()
  const routeLevels = partnershipRouteLevels(partnerships, result)
  let nextGenerationY = 0
  rowNumbers.forEach((row, index) => {
    generationY.set(row, nextGenerationY)
    const nextRow = rowNumbers[index + 1]
    if (nextRow === undefined) return
    const crossingParentChildCount = parentChildEdges.filter(([parentId, childId]) =>
      (rank.get(find(parentId)) ?? 0) === row && (rank.get(find(childId)) ?? 0) > row).length
    const rowPartnerships = partnerships.filter((partnership) => (rank.get(find(partnership.person1Id)) ?? 0) === row)
    const maximumRouteLevel = rowPartnerships.reduce((maximum, partnership) =>
      Math.max(maximum, routeLevels.get(partnership.id) ?? 0), 0)
    const connectionCount = crossingParentChildCount + rowPartnerships.length
    const densityExtra = Math.min(MAX_CONNECTION_GAP_EXTRA, Math.max(0, connectionCount - DENSE_CONNECTION_THRESHOLD) * CONNECTION_GAP_STEP)
    const routeExtra = maximumRouteLevel * PARTNERSHIP_ROUTE_LEVEL_GAP
    const skippedGenerationSpace = Math.max(0, nextRow - row - 1) * (NODE_HEIGHT + GENERATION_GAP)
    nextGenerationY += NODE_HEIGHT + GENERATION_GAP + Math.max(densityExtra, routeExtra) + skippedGenerationSpace
  })
  result.forEach((position, id) => {
    const row = rank.get(find(id)) ?? 0
    result.set(id, { x: position.x, y: generationY.get(row) ?? 0 })
  })
  return result
}

function compareBirthDates(first: string | null | undefined, second: string | null | undefined) {
  if (first && second) return first.localeCompare(second)
  if (first) return -1
  if (second) return 1
  return 0
}

function compareOptionalDates(first: string | null, second: string | null) {
  if (first && second) return first.localeCompare(second)
  if (first) return -1
  if (second) return 1
  return 0
}

function genderOrder(gender: string | null | undefined) {
  const normalized = gender?.trim().toUpperCase()
  if (normalized === 'MALE' || normalized === 'MOŠKI' || normalized === 'MOSKI' || normalized === 'M') return 0
  if (normalized === 'FEMALE' || normalized === 'ŽENSKI' || normalized === 'ZENSKI' || normalized === 'ŽENSKA' || normalized === 'ZENSKA' || normalized === 'F') return 2
  return 1
}

function average(entries: Array<number | undefined>) {
  const values = entries.filter((value): value is number => value !== undefined)
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined
}

function repeat(times: number, action: () => void) {
  for (let iteration = 0; iteration < times; iteration += 1) action()
}
