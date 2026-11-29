export type UUID = string

export interface FamilyTree {
  id: UUID
  name: string
  createdAt: string
  updatedAt: string
  access?: 'OWNER' | 'EDITOR' | 'VIEWER' | 'GUEST_OWNER'
  visibility?: 'PRIVATE' | 'RESTRICTED' | 'PUBLIC'
  publicShareId?: UUID | null
}

export type TreeVisibility = 'PRIVATE' | 'RESTRICTED' | 'PUBLIC'
export type TreePermission = 'VIEW' | 'EDIT'
export interface TreeMember { userId: UUID; email: string; displayName: string | null; permission: TreePermission }
export interface TreeMemberInput { email: string; permission: TreePermission }
export interface TreePublicLink { id: UUID; permission: TreePermission; enabled: boolean }
export interface TreePublicLinkInput { id?: UUID; permission: TreePermission; enabled: boolean }
export interface TreeSharing { visibility: TreeVisibility; publicLinks: TreePublicLink[]; members: TreeMember[] }

export interface Person {
  id: UUID
  treeId: UUID
  firstName: string
  middleName: string | null
  lastName: string | null
  maidenName: string | null
  gender: string | null
  birthDate: string | null
  deathDate: string | null
  birthPlace: string | null
  deathPlace: string | null
  notes: string | null
  photoUrl: string | null
  createdAt: string
  updatedAt: string
}

export type PersonInput = Pick<Person, 'firstName' | 'middleName' | 'lastName' | 'maidenName' | 'gender' | 'birthDate' | 'deathDate' | 'birthPlace' | 'deathPlace' | 'notes' | 'photoUrl'>
export type RelationshipType = 'BIOLOGICAL' | 'ADOPTIVE' | 'STEP' | 'OTHER'
export type PartnershipType = 'MARRIAGE' | 'PARTNERSHIP' | 'OTHER'

export interface ParentChildRelationship {
  id: UUID
  treeId: UUID
  parentId: UUID
  childId: UUID
  relationshipType: RelationshipType
  createdAt: string
}

export interface Partnership {
  id: UUID
  treeId: UUID
  person1Id: UUID
  person2Id: UUID
  partnershipType: PartnershipType
  startDate: string | null
  endDate: string | null
  isCurrent: boolean
  createdAt: string
}

export interface FamilyGraph {
  tree: FamilyTree
  people: Person[]
  parentChildRelationships: ParentChildRelationship[]
  partnerships: Partnership[]
  parentTreeLinks?: ParentTreeLink[]
}

export interface ParentTreeLink { personId: UUID; treeId: UUID; treeName: string }
export interface CreateParentTreeInput {
  name: string
  parent?: PersonInput
  existingParentId?: UUID
  relationshipType?: RelationshipType
  seedOnly?: boolean
}
export interface ApiError {
  status?: number
  code?: string
  message: string
  fieldErrors?: Record<string, string>
}
