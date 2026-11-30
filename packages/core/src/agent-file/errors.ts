export type AgentFileErrorCode =
  | 'arquivo-grande'
  | 'json-invalido'
  | 'formato-desconhecido'
  | 'versao-invalida'
  | 'versao-futura'
  | 'migracao-falhou'
  | 'campo-invalido'
  | 'id-duplicado'
  | 'slug-duplicado'
  | 'ligacao-orfa'
  | 'ligacao-duplicada'
  | 'delegacao-orfa'
  | 'delegacao-duplicada'
  | 'delegacao-propria'
  | 'arquivo-duplicado'

export interface AgentFileError {
  code: AgentFileErrorCode
  message: string
}

export type AgentFileErrorParams = Readonly<Record<string, string | number>>
