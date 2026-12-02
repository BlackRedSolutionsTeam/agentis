import { createContext } from 'react'
import type { DelegationAnalysis, Id } from '@agentis/core'

export interface CascadeEntry {
  delay: number
  mode: 'spring' | 'fade'
}

export const EMPTY_ANALYSIS: DelegationAnalysis = {
  roles: new Map(),
  delegates: new Map(),
  callers: new Map(),
  cycles: [],
  inCycle: new Set(),
  height: new Map(),
  level: new Map(),
  roots: [],
  componentOf: new Map(),
  components: [],
  componentChildren: [],
  steps: new Map(),
}

export const CascadeContext = createContext<ReadonlyMap<Id, CascadeEntry>>(new Map())
export const IssuesContext = createContext<ReadonlyMap<Id, readonly string[]>>(new Map())
export const RolesContext = createContext<DelegationAnalysis>(EMPTY_ANALYSIS)
