export type DomainErrorCode =
  | 'name-invalid'
  | 'slug-invalid'
  | 'slug-duplicated'
  | 'description-too-long'
  | 'instructions-too-long'
  | 'model-too-long'
  | 'tools-too-many'
  | 'tool-invalid'
  | 'color-invalid'
  | 'icon-invalid'
  | 'position-invalid'
  | 'file-path-invalid'
  | 'file-path-duplicated'
  | 'file-content-too-long'
  | 'files-too-many'
  | 'limit-agents'
  | 'limit-skills'
  | 'limit-links'
  | 'limit-delegations'
  | 'not-found'
  | 'link-duplicated'
  | 'delegation-self'
  | 'delegation-duplicated'
  | 'delegation-step-invalid'
  | 'export-options-invalid'
  | 'inputs-invalid'
  | 'position-exhausted'
  | 'listing-empty'

export interface DomainError {
  code: DomainErrorCode
  message: string
  field?: string
}

export function domainError(code: DomainErrorCode, message: string, field?: string): DomainError {
  return field === undefined ? { code, message } : { code, message, field }
}
