import { BaseEdge, EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react'
import type { PartnershipType } from '../types'
import { NODE_HEIGHT, partnershipRouteY } from './familyGraphLayout'

type PartnershipFlowEdge = Edge<{ partnershipType?: PartnershipType; isCurrent?: boolean; routeY?: number; sourceOffset?: number; targetOffset?: number; coParents?: boolean; crossingX?: number[]; graphScale?: number }, 'partnership'>

export function PartnershipEdge({ id, sourceX: fromX, sourceY, targetX: toX, targetY, style, label, data }: EdgeProps<PartnershipFlowEdge>) {
  const scale = data?.graphScale ?? 1
  const sourceX = fromX + (data?.sourceOffset ?? 0)
  const targetX = toX + (data?.targetOffset ?? 0)
  const routeY = data?.routeY ?? partnershipRouteY(Math.max(sourceY, targetY), 0)
  const direction = targetX >= sourceX ? 1 : -1
  const cornerRadius = Math.min(16 * scale, Math.abs(targetX - sourceX) / 4)
  const path = [
    `M ${sourceX} ${sourceY}`,
    `C ${sourceX} ${sourceY + 12 * scale}, ${sourceX} ${routeY}, ${sourceX + direction * cornerRadius} ${routeY}`,
    barPath(sourceX + direction * cornerRadius, targetX - direction * cornerRadius, routeY, data?.crossingX ?? [], 6 * scale),
    `C ${targetX} ${routeY}, ${targetX} ${targetY + 12 * scale}, ${targetX} ${targetY}`,
  ].join(' ')
  const labelX = (sourceX + targetX) / 2
  const labelY = Math.min(sourceY, targetY) - (NODE_HEIGHT + 17) * scale
  return <>
    {!data?.isCurrent && <BaseEdge id={id} path={path} className={data?.coParents ? 'coparent-edge-path' : 'partnership-edge-path'} style={{ ...style, strokeLinecap: 'round', strokeLinejoin: 'round' }} interactionWidth={40 * Math.max(1, scale)} />}
    {label && <EdgeLabelRenderer>
      <div
        className={`partnership-edge-label ${data?.isCurrent ? 'current' : ''}`}
        role="img"
        aria-label={typeof label === 'string' ? label : undefined}
        style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
      >
        {data?.partnershipType === 'MARRIAGE' && <WeddingRingsIcon />}
        <span>{label}</span>
      </div>
    </EdgeLabelRenderer>}
  </>
}

function barPath(startX: number, endX: number, y: number, crossings: number[], gap: number) {
  const direction = endX >= startX ? 1 : -1
  const offsets = crossings.map((x) => (x - startX) * direction)
    .filter((offset) => offset > gap && offset < Math.abs(endX - startX) - gap)
    .sort((a, b) => a - b)
  let lastEnd = 0
  const path: string[] = []
  for (const at of offsets) {
    const before = Math.max(lastEnd, at - gap)
    if (before > lastEnd) path.push(`L ${startX + direction * before} ${y}`)
    lastEnd = at + gap
    path.push(`M ${startX + direction * lastEnd} ${y}`)
  }
  path.push(`L ${endX} ${y}`)
  return path.join(' ')
}

export function WeddingRingsIcon() {
  return (
    <svg viewBox="0 0 32 20" aria-hidden="true" focusable="false">
      <circle cx="11" cy="12" r="6" />
      <circle cx="21" cy="12" r="6" />
      <path d="M18.5 5.2 21 1.8l2.5 3.4L21 7.6Z" />
    </svg>
  )
}
