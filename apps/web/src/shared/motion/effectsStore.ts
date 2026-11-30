import { create } from 'zustand'

export type EffectsPreference = 'full' | 'reduced'
export type EnergyPreference = 'auto' | 'high' | 'medium' | 'low'

const ENERGY_KEY = 'agentis:v1:energy'
const ENERGY_VALUES: readonly EnergyPreference[] = ['auto', 'high', 'medium', 'low']

function readEnergy(): EnergyPreference {
  try {
    const stored = window.localStorage.getItem(ENERGY_KEY)
    return ENERGY_VALUES.find((value) => value === stored) ?? 'auto'
  } catch {
    return 'auto'
  }
}

function writeEnergy(value: EnergyPreference): void {
  try {
    window.localStorage.setItem(ENERGY_KEY, value)
  } catch {
    return
  }
}

interface EffectsState {
  preference: EffectsPreference
  energy: EnergyPreference
  setPreference: (preference: EffectsPreference) => void
  setEnergy: (energy: EnergyPreference) => void
}

export const useEffectsStore = create<EffectsState>((set) => ({
  preference: 'full',
  energy: readEnergy(),
  setPreference: (preference) => {
    set({ preference })
  },
  setEnergy: (energy) => {
    writeEnergy(energy)
    set({ energy })
  },
}))
