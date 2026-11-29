import { useEffect, useMemo, useRef, useState } from 'react'
import ELK from 'elkjs/lib/elk.bundled.js'
import {
  Background, ControlButton, Controls, ReactFlow, ReactFlowProvider, SelectionMode, useEdgesState, useNodesState, useReactFlow, useStoreApi, type Edge, type Rect,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { FamilyGraph, ParentTreeLink, Person, UUID } from '../types'
import { PersonNode, type PersonFlowNode } from './PersonNode'
import { useI18n } from '../i18n'
import { arrangeFamilyTreePositions, joinsPartnerCards, NODE_HEIGHT, NODE_WIDTH, PARTNER_GAP } from './familyGraphLayout'
import { closestEdgeIdFromPointElements, completeFamilyBranchEdgeIds, focusedViewportLeftOfDetails, mobileFocusedViewport, personIdsForGraphEdges, selectPersonOccurrences } from './familyGraphInteractions'
import { findVisualGraphOccurrences, validateVisualGraphPositions } from './familyGraphOccurrences'
import { PartnershipEdge } from './PartnershipEdge'
import { ParentChildEdge } from './ParentChildEdge'
import { displayFamilyGraph, partnershipPresentation, sharedFamilyEdgeId, sharedFamilyTrunkEdgeId, sharedParentFamilies } from './familyGraphEdges'
import { routeFamilyEdges, type GraphPoint } from './familyGraphRouting'
import { partnershipStatusLabel } from '../i18n'
import { FitViewIcon, MinusIcon, PlusIcon, RectangleSelectIcon } from './Icons'

const elk = new ELK()
const nodeTypes = { person: PersonNode }
const edgeTypes = { parentChild: ParentChildEdge, partnership: PartnershipEdge }
const BASE_GRAPH_FONT_SIZE = 18

interface Props {
  graph: FamilyGraph
  readOnly?: boolean
  selectedPersonIds: UUID[]
  edgeSelectionActive: boolean
  focusId: string | null
  bulkSelection?: boolean
  onToggleBulkSelection?: () => void
  onStartBulkSelection?: (personId: UUID) => void
  onBulkSelect?: (personIds: UUID[]) => void
  onSelect: (personId: UUID, nodeId: string) => void
  onToggleSelect: (personId: UUID) => void
  onSelectConnection: (personIds: UUID[]) => void
  onClearSelection: () => void
  onAddRelative: (personId: UUID, nodeId: string, kind: 'parent' | 'child' | 'partner') => void
  onOpenParentTree?: (link: ParentTreeLink) => void
}

export function FamilyGraphCanvas(props: Props) {
  return <ReactFlowProvider><Canvas {...props} /></ReactFlowProvider>
}

function Canvas({ graph, readOnly = false, selectedPersonIds, edgeSelectionActive, focusId, bulkSelection = false, onToggleBulkSelection, onStartBulkSelection, onBulkSelect, onSelect, onToggleSelect, onSelectConnection, onClearSelection, onAddRelative, onOpenParentTree }: Props) {
  const { t } = useI18n()
  const [nodes, setNodes, onNodesChange] = useNodesState<PersonFlowNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const store = useStoreApi()
  const selectionRect = useRef<Rect | null>(null)
  const [shiftHeld, setShiftHeld] = useState(false)
  const [touchSelection, setTouchSelection] = useState(() => window.matchMedia('(pointer: coarse), (hover: none)').matches)
  useEffect(() => {
    const touchQuery = window.matchMedia('(pointer: coarse), (hover: none)')
    const updateTouch = () => setTouchSelection(touchQuery.matches)
    const updateShift = (event: KeyboardEvent) => setShiftHeld(event.shiftKey)
    const resetShift = () => setShiftHeld(false)
    touchQuery.addEventListener('change', updateTouch)
    window.addEventListener('keydown', updateShift)
    window.addEventListener('keyup', updateShift)
    window.addEventListener('blur', resetShift)
    return () => {
      touchQuery.removeEventListener('change', updateTouch)
      window.removeEventListener('keydown', updateShift)
      window.removeEventListener('keyup', updateShift)
      window.removeEventListener('blur', resetShift)
    }
  }, [])
  const boxSelection = bulkSelection && (touchSelection || shiftHeld)
  useEffect(() => {
    if (!bulkSelection) return
    return store.subscribe((state) => {
      if (state.userSelectionActive && state.userSelectionRect) selectionRect.current = state.userSelectionRect
    })
  }, [bulkSelection, store])
  const fontProbe = useRef<HTMLSpanElement>(null)
  const [graphScale, setGraphScale] = useState(() =>
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / BASE_GRAPH_FONT_SIZE,
  )
  const flow = useReactFlow<PersonFlowNode, Edge>()
  const visualOccurrences = useMemo(() => findVisualGraphOccurrences(graph), [graph])
  const peopleById = useMemo(() => new Map(graph.people.map((person) => [person.id, person])), [graph.people])
  const parentTreesByPerson = useMemo(() => {
    const linksByPerson = new Map<UUID, ParentTreeLink[]>()
    for (const link of graph.parentTreeLinks ?? []) {
      const links = linksByPerson.get(link.personId) ?? []
      links.push(link)
      linksByPerson.set(link.personId, links)
    }
    return linksByPerson
  }, [graph.parentTreeLinks])
  const visualPeople = useMemo<Array<{ id: string; person: Person; isAlias: boolean }>>(() => visualOccurrences.occurrences.flatMap((occurrence) => {
    const person = peopleById.get(occurrence.personId)
    return person ? [{ id: occurrence.id, person, isAlias: occurrence.isAlias }] : []
  }), [peopleById, visualOccurrences.occurrences])
  const { graph: displayGraph, endpoints: displayEndpoints } = useMemo(
    () => displayFamilyGraph(graph, visualOccurrences), [graph, visualOccurrences],
  )
  const sharedFamilies = useMemo(() => sharedParentFamilies(displayGraph, displayEndpoints), [displayGraph, displayEndpoints])
  const sharedRelationships = useMemo(() => new Set(
    sharedFamilies.flatMap((family) => family.children.flatMap((child) => child.relationships.map((relationship) => relationship.id))),
  ), [sharedFamilies])
  const partnershipDisplay = useMemo(() => partnershipPresentation(graph.partnerships), [graph.partnerships])
  const sharedBranchesByEdgeId = useMemo(() => new Map<string, { family: (typeof sharedFamilies)[number]; part: 'trunk' | 'child' }>(
    sharedFamilies.flatMap((family) => [
      [sharedFamilyTrunkEdgeId(family.partnership.id), { family, part: 'trunk' as const }] as const,
      ...family.children.map((child) => [
        sharedFamilyEdgeId(family.partnership.id, child.childId),
        { family, part: 'child' as const },
      ] as const),
    ]),
  ), [sharedFamilies])
  const layoutPartnerships = useMemo(() => displayGraph.partnerships.flatMap((partnership) => {
    const endpoints = displayEndpoints.get(partnership.id)
    return endpoints ? [{
      id: partnership.id,
      person1Id: endpoints.sourceId,
      person2Id: endpoints.targetId,
      partnershipType: partnership.partnershipType,
      isCurrent: partnershipDisplay.get(partnership.id)?.currentOnCanvas ?? false,
      startDate: partnership.startDate,
      createdAt: partnership.createdAt,
    }] : []
  }), [displayGraph.partnerships, displayEndpoints, partnershipDisplay])

  const graphEdges = useMemo<Edge[]>(() => [
    ...graph.parentChildRelationships.filter((relation) => !sharedRelationships.has(relation.id)).flatMap((relation) => {
      const endpoints = visualOccurrences.relationshipEndpoints.get(relation.id)
      return endpoints ? [{
      id: `pc-${relation.id}`, source: endpoints.sourceId, target: endpoints.targetId,
      sourceHandle: 'child', targetHandle: 'parent', type: 'parentChild',
      style: {
        stroke: relation.relationshipType === 'BIOLOGICAL' ? '#899b90' : '#aa9b84',
        strokeWidth: 3.15,
        strokeDasharray: relation.relationshipType === 'BIOLOGICAL' ? undefined : '6 5',
      },
    }] : []
    }),
    ...sharedFamilies.flatMap((family) => family.children.flatMap((child) => {
      const partnershipEndpoints = displayEndpoints.get(family.partnership.id)
      const childEndpoints = visualOccurrences.relationshipEndpoints.get(child.relationships[0].id)
      return partnershipEndpoints && childEndpoints ? [{
      id: sharedFamilyEdgeId(family.partnership.id, child.childId),
      source: partnershipEndpoints.sourceId,
      target: childEndpoints.targetId,
      sourceHandle: 'child', targetHandle: 'parent', type: 'parentChild',
      style: {
        stroke: child.relationships.every((relationship) => relationship.relationshipType === 'BIOLOGICAL') ? '#899b90' : '#aa9b84',
        strokeWidth: 3.15,
        strokeDasharray: child.relationships.every((relationship) => relationship.relationshipType === 'BIOLOGICAL') ? undefined : '6 5',
      },
    }] : []
    })),
    ...sharedFamilies.flatMap((family) => {
      const endpoints = displayEndpoints.get(family.partnership.id)
      return endpoints ? [{
      id: sharedFamilyTrunkEdgeId(family.partnership.id),
      source: endpoints.sourceId, target: endpoints.targetId,
      type: 'parentChild',
      style: { stroke: '#899b90', strokeWidth: 3.15 },
    }] : []
    }),
    ...displayGraph.partnerships.flatMap((relation) => {
      const endpoints = displayEndpoints.get(relation.id)
      const presentation = partnershipDisplay.get(relation.id)
      const isCurrent = presentation?.currentOnCanvas ?? false
      const coParents = !presentation
      return endpoints ? [{
      id: `partner-${relation.id}`, source: endpoints.sourceId, target: endpoints.targetId,
      sourceHandle: 'partner-bottom-source', targetHandle: 'partner-bottom-target', type: 'partnership',
      selectable: !isCurrent, focusable: !isCurrent,
      style: { stroke: coParents ? '#899b90' : '#c47b70', strokeWidth: 3.15, strokeDasharray: coParents ? '6 5' : undefined },
      label: presentation?.showLabel ? partnershipStatusLabel(relation.partnershipType, t) : undefined,
      data: { partnershipType: relation.partnershipType, isCurrent, coParents },
    }] : []
    }),
  ], [graph.parentChildRelationships, displayGraph.partnerships, partnershipDisplay, sharedFamilies, sharedRelationships, t, displayEndpoints, visualOccurrences.relationshipEndpoints])

  useEffect(() => {
    const probe = fontProbe.current
    if (!probe || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setGraphScale(entry.contentRect.width / BASE_GRAPH_FONT_SIZE)
    })
    observer.observe(probe)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let current = true
    // ELK and routing use one coordinate system. Scale cards and all route points together for rendering.
    const scalePoint = ({ x, y }: GraphPoint) => ({ x: x * graphScale, y: y * graphScale })
    const layout = async () => {
      const result = await elk.layout({
        id: 'root',
        layoutOptions: {
          'elk.algorithm': 'layered', 'elk.direction': 'DOWN', 'elk.spacing.nodeNode': '48',
          'elk.layered.spacing.nodeNodeBetweenLayers': '90', 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
        },
        children: visualPeople.map((occurrence) => ({ id: occurrence.id, width: NODE_WIDTH, height: NODE_HEIGHT })),
        edges: graph.parentChildRelationships.flatMap((relation) => {
          const endpoints = visualOccurrences.relationshipEndpoints.get(relation.id)
          return endpoints ? [{
          id: relation.id,
          sources: [endpoints.sourceId],
          targets: [endpoints.targetId],
        }] : []
        }),
      })
      if (!current) return
      const positions = arrangeFamilyTreePositions(
        new Map((result.children ?? []).map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0 }])),
        visualPeople.map((occurrence) => occurrence.id),
        graph.parentChildRelationships.flatMap((relationship): Array<[string, string]> => {
          const endpoints = visualOccurrences.relationshipEndpoints.get(relationship.id)
          return endpoints ? [[endpoints.sourceId, endpoints.targetId]] : []
        }),
        layoutPartnerships,
        new Map(visualPeople.map((occurrence) => [occurrence.id, occurrence.person.gender])),
        new Map(visualPeople.map((occurrence) => [occurrence.id, occurrence.person.birthDate])),
        visualOccurrences.ranks,
      )
      validateVisualGraphPositions(graph, visualOccurrences, positions)
      setNodes(visualPeople.map((occurrence) => {
        const position = positions.get(occurrence.id)
        const joinedPartners = layoutPartnerships.filter((partnership) => joinsPartnerCards(partnership.partnershipType)).flatMap((partnership) => {
          if (partnership.person1Id === occurrence.id) return [partnership.person2Id]
          if (partnership.person2Id === occurrence.id) return [partnership.person1Id]
          return []
        }).map((partnerId) => positions.get(partnerId)).filter((partnerPosition): partnerPosition is { x: number; y: number } => Boolean(partnerPosition))
        return {
          id: occurrence.id,
          type: 'person',
          position: scalePoint(position ?? { x: 0, y: 0 }),
          style: { width: NODE_WIDTH * graphScale, height: NODE_HEIGHT * graphScale },
          data: {
            person: occurrence.person,
            parentTreeLinks: parentTreesByPerson.get(occurrence.person.id),
            onAddRelative: (kind) => onAddRelative(occurrence.person.id, occurrence.id, kind),
            quickAddEnabled: !readOnly,
            canAddParent: graph.parentChildRelationships.filter((relationship) => relationship.childId === occurrence.person.id).length < 2,
            isAlias: occurrence.isAlias,
            joinedPartnerLeft: joinedPartners.some((partnerPosition) => partnerPosition.x < (position?.x ?? 0) && partnerPosition.y === position?.y && Math.abs(partnerPosition.x - (position?.x ?? 0)) <= NODE_WIDTH + PARTNER_GAP + 1),
            joinedPartnerRight: joinedPartners.some((partnerPosition) => partnerPosition.x > (position?.x ?? 0) && partnerPosition.y === position?.y && Math.abs(partnerPosition.x - (position?.x ?? 0)) <= NODE_WIDTH + PARTNER_GAP + 1),
          },
          selected: selectedPersonIds.includes(occurrence.person.id),
          draggable: false,
        }
      }))
      const routing = routeFamilyEdges(positions, layoutPartnerships, graphEdges.filter((edge) => edge.id.startsWith('pc-')))
      const familyStemLength = 36
      const familyOrigins = sharedFamilies.flatMap(({ partnership }) => {
        const route = routing.partnerRoutes.get(partnership.id)
        return route ? [route.center] : []
      })
      const positionedEdges = graphEdges.map((edge) => {
        const sharedBranch = sharedBranchesByEdgeId.get(edge.id)
        if (sharedBranch) {
          const partnerRoute = routing.partnerRoutes.get(sharedBranch.family.partnership.id)
          const source = positions.get(edge.source)
          const target = positions.get(edge.target)
          if (!partnerRoute || !source || !target) return edge
          const branchOrigin = { ...partnerRoute.center, splitY: partnerRoute.center.y + familyStemLength }
          return {
            ...edge,
            data: {
              graphScale,
              branchOrigin: { ...scalePoint(branchOrigin), splitY: branchOrigin.splitY * graphScale },
              branchPart: sharedBranch.part,
              route: sharedBranch.part === 'child' ? routing.routeBranch(
                { x: branchOrigin.x, y: branchOrigin.splitY },
                { x: target.x + NODE_WIDTH / 2, y: target.y - 2 },
                source.y,
              )?.map(scalePoint) : undefined,
            },
          }
        }
        if (edge.id.startsWith('partner-')) {
          const route = routing.partnerRoutes.get(edge.id.slice('partner-'.length))
          const crossingX = route ? familyOrigins.filter((origin) =>
            origin.y < route.center.y && route.center.y < origin.y + familyStemLength
            && Math.abs(origin.x - route.center.x) > 12).map(({ x }) => x) : []
          return route ? { ...edge, data: {
            ...edge.data, graphScale, routeY: route.center.y * graphScale,
            sourceOffset: route.sourceOffset * graphScale, targetOffset: route.targetOffset * graphScale,
            crossingX: crossingX.map((x) => x * graphScale),
          } } : edge
        }
        const source = positions.get(edge.source)
        const target = positions.get(edge.target)
        if (!source || !target) return edge
        const sourceOffset = routing.directPorts.source.get(edge.id) ?? 0
        const targetOffset = routing.directPorts.target.get(edge.id) ?? 0
        const route = routing.routeBranch(
          { x: source.x + NODE_WIDTH / 2 + sourceOffset, y: source.y + NODE_HEIGHT + 2 },
          { x: target.x + NODE_WIDTH / 2 + targetOffset, y: target.y - 2 },
          source.y,
        )
        return { ...edge, data: {
          graphScale, sourceOffset: sourceOffset * graphScale, targetOffset: targetOffset * graphScale, route: route?.map(scalePoint),
        } }
      })
      setEdges(positionedEdges)
      requestAnimationFrame(() => flow.fitView({ padding: 0.25, duration: 500 }))
    }
    void layout()
    return () => { current = false }
  }, [graph, graphEdges, graphScale, flow, layoutPartnerships, setEdges, setNodes, sharedBranchesByEdgeId, sharedFamilies, visualOccurrences, visualPeople, parentTreesByPerson])

  const displayedNodes = useMemo(() => {
    const focusedNodeId = nodes.some(({ id }) => id === focusId) ? focusId : focusId && visualOccurrences.preferredOccurrenceByPerson.get(focusId)
    return selectPersonOccurrences(nodes, selectedPersonIds, edgeSelectionActive).map((node) => {
      return { ...node, data: { ...node.data, quickAddEnabled: !bulkSelection && node.data.quickAddEnabled, onOpenParentTree: !bulkSelection && node.id === focusedNodeId ? onOpenParentTree : undefined } }
    })
  }, [nodes, edgeSelectionActive, selectedPersonIds, focusId, bulkSelection, onOpenParentTree, visualOccurrences])

  useEffect(() => {
    if (!focusId) return
    const fallbackPersonId = selectedPersonIds.length === 1 ? selectedPersonIds[0] : focusId
    const preferredOccurrenceId = visualOccurrences.preferredOccurrenceByPerson.get(fallbackPersonId)
    const node = flow.getNode(focusId) ?? (preferredOccurrenceId ? flow.getNode(preferredOccurrenceId) : undefined)
    if (!node) return
    const nodeCenter = { x: node.position.x + NODE_WIDTH * graphScale / 2, y: node.position.y + NODE_HEIGHT * graphScale / 2 }
    const viewport = document.querySelector<HTMLElement>('.canvas-area .react-flow')?.getBoundingClientRect()
    const touchDevice = window.matchMedia('(pointer: coarse), (hover: none)').matches
    if (touchDevice && window.matchMedia('(max-width: 520px)').matches) {
      if (viewport) {
        const visibleHeight = Math.max(1, window.innerHeight / 2 - viewport.top)
        void flow.setViewport(mobileFocusedViewport(nodeCenter, viewport.width, visibleHeight, graphScale, !readOnly), { duration: 600 })
        return
      }
    }
    if (!touchDevice && viewport) {
      const details = document.querySelector<HTMLElement>('.details-panel')?.getBoundingClientRect()
      const visibleWidth = details ? Math.min(viewport.width, Math.max(0, details.left - viewport.left)) : viewport.width
      if (details && details.left < viewport.right && visibleWidth > 0) {
        void flow.setViewport(focusedViewportLeftOfDetails(nodeCenter, visibleWidth, viewport.height, graphScale), { duration: 600 })
        return
      }
    }
    void flow.setCenter(nodeCenter.x, nodeCenter.y, { zoom: 1.25, duration: 600 })
  }, [focusId, flow, graphScale, nodes, readOnly, selectedPersonIds, visualOccurrences.preferredOccurrenceByPerson])

  const personIdFromNodeTarget = (target: EventTarget) => {
    const nodeId = target instanceof Element ? target.closest<HTMLElement>('.react-flow__node')?.dataset.id : undefined
    return nodeId ? flow.getNode(nodeId)?.data.person.id : undefined
  }
  const toggleBulkPerson = (personId: UUID) => {
    onBulkSelect?.(selectedPersonIds.includes(personId)
      ? selectedPersonIds.filter((id) => id !== personId)
      : [...selectedPersonIds, personId])
  }

  return (
    <ReactFlow<PersonFlowNode, Edge>
      className={bulkSelection ? 'bulk-selection-active' : undefined}
      nodes={displayedNodes} edges={edges} nodeTypes={nodeTypes}
      onNodesChange={(changes) => onNodesChange(changes.filter((change) => change.type !== 'select'))}
      onEdgesChange={(changes) => onEdgesChange(bulkSelection ? changes.filter((change) => change.type !== 'select') : changes)}
      edgeTypes={edgeTypes}
      selectionOnDrag={boxSelection}
      selectionKeyCode={onStartBulkSelection ? null : 'Shift'}
      selectionMode={bulkSelection ? SelectionMode.Partial : SelectionMode.Full}
      panOnDrag={!boxSelection}
      zoomOnDoubleClick={!bulkSelection}
      deleteKeyCode={bulkSelection ? null : 'Backspace'}
      onSelectionStart={() => { selectionRect.current = null }}
      onSelectionEnd={() => {
        const rectangle = selectionRect.current
        selectionRect.current = null
        if (!bulkSelection || !rectangle) return
        const { x, y, zoom } = flow.getViewport()
        const selected = flow.getIntersectingNodes({
          x: (rectangle.x - x) / zoom, y: (rectangle.y - y) / zoom,
          width: rectangle.width / zoom, height: rectangle.height / zoom,
        })
        onBulkSelect?.([...new Set([...selectedPersonIds, ...selected.map((node) => node.data.person.id)])])
      }}
      onClickCapture={(event) => {
        if (!bulkSelection) return
        const personId = personIdFromNodeTarget(event.target)
        if (!personId) return
        event.stopPropagation()
        toggleBulkPerson(personId)
      }}
      onNodeClick={(event, node) => {
        if (bulkSelection) return
        if (!readOnly && event.shiftKey && onStartBulkSelection) onStartBulkSelection(node.data.person.id)
        else if (!readOnly && (event.ctrlKey || event.metaKey || event.shiftKey)) onToggleSelect(node.data.person.id)
        else onSelect(node.data.person.id, node.id)
      }} minZoom={0.08 / Math.max(1, graphScale)} maxZoom={2.5} fitView nodesDraggable={false} elementsSelectable elevateEdgesOnSelect
      onEdgeClick={(event, edge) => {
        if (bulkSelection) return
        const pointElements = document.elementsFromPoint?.(event.clientX, event.clientY) ?? []
        const closestEdgeId = closestEdgeIdFromPointElements(pointElements, edge.id, event.clientX, event.clientY)
        const selectedEdges = new Set(completeFamilyBranchEdgeIds([closestEdgeId], sharedFamilies))
        setEdges((existing) => existing.map((candidate) => ({ ...candidate, selected: selectedEdges.has(candidate.id) })))
        const personIds = personIdsForGraphEdges([closestEdgeId], displayGraph, sharedFamilies)
        if (personIds.length) {
          onSelectConnection(personIds)
          return
        }
        const fallbackPersonIds = [flow.getNode(edge.source)?.data.person.id, flow.getNode(edge.target)?.data.person.id]
          .filter((personId): personId is UUID => personId !== undefined)
        onSelectConnection([...new Set(fallbackPersonIds)])
      }}
      onPaneClick={() => {
        setEdges((existing) => existing.map((edge) => ({ ...edge, selected: false })))
        if (bulkSelection) onBulkSelect?.([])
        else onClearSelection()
      }}
      proOptions={{ hideAttribution: true }}
    >
      <span className="graph-font-size-probe" ref={fontProbe} aria-hidden="true" />
      <Background color="#e1e6e1" gap={28} size={0.8} />
      <Controls showZoom={false} showFitView={false} showInteractive={false}>
        {onToggleBulkSelection && <ControlButton data-tooltip={t('selectMultiplePeople')} aria-label={t('selectMultiplePeople')} aria-pressed={bulkSelection} onClick={onToggleBulkSelection}>
          <RectangleSelectIcon />
        </ControlButton>}
        <ControlButton data-tooltip={t('zoomIn')} aria-label={t('zoomIn')} onClick={() => { void flow.zoomIn({ duration: 350 }) }}>
          <PlusIcon />
        </ControlButton>
        <ControlButton data-tooltip={t('zoomOut')} aria-label={t('zoomOut')} onClick={() => { void flow.zoomOut({ duration: 350 }) }}>
          <MinusIcon />
        </ControlButton>
        <ControlButton data-tooltip={t('fitView')} aria-label={t('fitView')} onClick={() => { void flow.fitView({ padding: 0.25, duration: 500 }) }}>
          <FitViewIcon />
        </ControlButton>
      </Controls>
    </ReactFlow>
  )
}
