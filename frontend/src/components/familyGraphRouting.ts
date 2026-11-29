import { NODE_HEIGHT, NODE_WIDTH, partnershipRouteLevels, partnershipRouteY, type LayoutPartnership } from './familyGraphLayout'

export interface GraphPoint { x: number; y: number }
interface Branch { id: string; source: string; target: string }
interface Interval { left: number; right: number }

const CARD_CLEARANCE = 18
const LABEL_CLEARANCE = 39

export function routeFamilyEdges(
  positions: ReadonlyMap<string, GraphPoint>,
  partnerships: LayoutPartnership[],
  directBranches: Branch[],
) {
  const levels = partnershipRouteLevels(partnerships, positions)
  const partnerPorts = offsetsAtNodes(partnerships.filter(({ isCurrent }) => !isCurrent).map(({ id, person1Id, person2Id }) => ({
    id, source: person1Id, target: person2Id,
  })), positions, levels)
  const rows = new Map<number, Interval[]>()
  positions.forEach(({ x, y }) => {
    const row = rows.get(y) ?? []
    row.push({ left: x - CARD_CLEARANCE, right: x + NODE_WIDTH + CARD_CLEARANCE })
    rows.set(y, row)
  })

  const partnerRoutes = new Map<string, { level: number; sourceOffset: number; targetOffset: number; center: GraphPoint }>()
  const lastPartnershipY = new Map<number, number>()
  partnerships.forEach(({ id, person1Id, person2Id, isCurrent }) => {
    const source = positions.get(person1Id)
    const target = positions.get(person2Id)
    if (!source || !target) return
    const level = levels.get(id) ?? 0
    const sourceOffset = partnerPorts.source.get(id) ?? 0
    const targetOffset = partnerPorts.target.get(id) ?? 0
    const cardBottom = source.y + NODE_HEIGHT
    const y = isCurrent ? cardBottom : partnershipRouteY(cardBottom + 2, level)
    const x = (source.x + target.x + sourceOffset + targetOffset) / 2 + NODE_WIDTH / 2
    partnerRoutes.set(id, { level, sourceOffset, targetOffset, center: { x, y } })
    if (!isCurrent) lastPartnershipY.set(source.y, Math.max(lastPartnershipY.get(source.y) ?? y, y))
  })

  const directPorts = offsetsAtNodes(directBranches, positions, undefined, new Set(
    partnerships.flatMap(({ person1Id, person2Id }) => [person1Id, person2Id]),
  ))
  const longLanes: Array<{ x: number; from: number; to: number }> = []
  const routeBranch = (source: GraphPoint, target: GraphPoint, sourceRow: number): GraphPoint[] | undefined => {
    const intermediate = [...rows].filter(([row]) => row > sourceRow && row < target.y)
    if (intermediate.length === 0) return undefined
    const firstRowY = Math.min(...intermediate.map(([row]) => row))
    const departure = Math.min(firstRowY - LABEL_CLEARANCE, Math.max(source.y + 26, (lastPartnershipY.get(sourceRow) ?? source.y) + 28))
    const arrival = target.y - LABEL_CLEARANCE
    const forbidden = intermediate.flatMap(([, cards]) => cards)
    longLanes.forEach(({ x, from, to }) => {
      if (departure < to && arrival > from) forbidden.push({ left: x - 12, right: x + 12 })
    })
    const x = closestClearLane(source.x, target.x, forbidden)
    longLanes.push({ x, from: departure, to: arrival })
    return [source, { x: source.x, y: departure }, { x, y: departure }, { x, y: arrival }, { x: target.x, y: arrival }, target]
  }
  return { partnerRoutes, directPorts, routeBranch }
}

function offsetsAtNodes(branches: Branch[], positions: ReadonlyMap<string, GraphPoint>, partnershipLevels?: Map<string, number>, partnered = new Set<string>()) {
  const nodes = new Map<string, Array<{ branch: Branch; role: 'source' | 'target'; neighbor: string }>>()
  const add = (id: string, branch: Branch, role: 'source' | 'target', neighbor: string) => {
    const ports = nodes.get(id) ?? []
    ports.push({ branch, role, neighbor })
    nodes.set(id, ports)
  }
  branches.forEach((branch) => {
    add(branch.source, branch, 'source', branch.target)
    add(branch.target, branch, 'target', branch.source)
  })
  const source = new Map<string, number>()
  const target = new Map<string, number>()
  nodes.forEach((ports, id) => {
    const nodeX = positions.get(id)?.x ?? 0
    const portGroups = partnershipLevels ? [ports] : [ports.filter((port) => port.role === 'source'), ports.filter((port) => port.role === 'target')]
    for (const group of portGroups) {
      const entries = group.sort((a, b) => {
        const aX = positions.get(a.neighbor)?.x ?? 0
        const bX = positions.get(b.neighbor)?.x ?? 0
        if (partnershipLevels) {
          // On each side the deeper route needs the more central port to clear the shorter bar.
          const left = aX < nodeX
          const sideOrder = Number(!left) - Number(bX >= nodeX)
          const depthOrder = (partnershipLevels.get(a.branch.id) ?? 0) - (partnershipLevels.get(b.branch.id) ?? 0)
          return sideOrder || bX - aX || (left ? depthOrder : -depthOrder) || a.branch.id.localeCompare(b.branch.id)
        }
        return aX - bX || a.branch.id.localeCompare(b.branch.id)
      })
      const step = Math.min(18, 104 / Math.max(1, entries.length - 1))
      entries.forEach(({ branch, neighbor, role }, index) => {
        let offset = (index - (entries.length - 1) / 2) * step
        if (entries.length === 1 && role === 'source' && partnered.has(id)) {
          offset = (positions.get(neighbor)?.x ?? 0) < (positions.get(id)?.x ?? 0) ? -24 : 24
        }
        ;(role === 'source' ? source : target).set(branch.id, offset)
      })
    }
  })
  return { source, target }
}

function closestClearLane(source: number, target: number, forbidden: Interval[]): number {
  const midpoint = (source + target) / 2
  const candidates = [midpoint, ...forbidden.flatMap(({ left, right }) => [left, right])]
  // Prefer a short route, with the midpoint as a deterministic tie-breaker.
  const cost = (x: number) => Math.abs(x - source) + Math.abs(x - target) + Math.abs(x - midpoint) * 0.1
  candidates.sort((a, b) => cost(a) - cost(b) || a - b)
  return candidates.find((x) => forbidden.every(({ left, right }) => x <= left || x >= right)) ?? midpoint
}

export function roundedBranchPath(points: GraphPoint[], scale = 1): string {
  const path = [`M ${points[0].x} ${points[0].y}`]
  for (let index = 1; index < points.length - 1; index += 1) {
    const before = points[index - 1]
    const corner = points[index]
    const after = points[index + 1]
    const radius = Math.min(12 * scale, distance(before, corner) / 2, distance(after, corner) / 2)
    const start = towards(corner, before, radius)
    const end = towards(corner, after, radius)
    path.push(`L ${start.x} ${start.y} Q ${corner.x} ${corner.y} ${end.x} ${end.y}`)
  }
  const last = points[points.length - 1]
  return [...path, `L ${last.x} ${last.y}`].join(' ')
}

function distance(a: GraphPoint, b: GraphPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function towards(from: GraphPoint, to: GraphPoint, length: number): GraphPoint {
  const ratio = length / (distance(from, to) || 1)
  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio }
}
