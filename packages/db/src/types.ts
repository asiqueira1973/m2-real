
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "m2_anuncios": {
                  Row: {
                    "andar": number | null,"area_privativa": number | null,"area_privativa_max": number | null,"area_privativa_min": number | null,"atualizado_em": string,"casado_manual": boolean,"coletado_em": string,"confianca_casamento": number | null,"criado_em": string,"dominio": string,"execucao_id": string,"finalidade": Database["public"]['Enums']["m2_finalidade_anuncio"] | null,"fonte": Database["public"]['Enums']["m2_fonte_dado"],"id": string,"logradouro_extraido": string | null,"nome_condominio": string | null,"numero_extraido": number | null,"planta_id": string | null,"preco_pedido": number | null,"predio_id": string | null,"quartos": number | null,"status_casamento": Database["public"]['Enums']["m2_status_casamento"],"url": string,"vagas": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "andar"?: number | null,"area_privativa"?: number | null,"area_privativa_max"?: number | null,"area_privativa_min"?: number | null,"atualizado_em"?: string,"casado_manual"?: boolean,"coletado_em"?: string,"confianca_casamento"?: number | null,"criado_em"?: string,"dominio": string,"execucao_id": string,"finalidade"?: Database["public"]['Enums']["m2_finalidade_anuncio"] | null,"fonte": Database["public"]['Enums']["m2_fonte_dado"],"id"?: string,"logradouro_extraido"?: string | null,"nome_condominio"?: string | null,"numero_extraido"?: number | null,"planta_id"?: string | null,"preco_pedido"?: number | null,"predio_id"?: string | null,"quartos"?: number | null,"status_casamento"?: Database["public"]['Enums']["m2_status_casamento"],"url": string,"vagas"?: number | null
                  }
                  Update: {
                    "andar"?: number | null,"area_privativa"?: number | null,"area_privativa_max"?: number | null,"area_privativa_min"?: number | null,"atualizado_em"?: string,"casado_manual"?: boolean,"coletado_em"?: string,"confianca_casamento"?: number | null,"criado_em"?: string,"dominio"?: string,"execucao_id"?: string,"finalidade"?: Database["public"]['Enums']["m2_finalidade_anuncio"] | null,"fonte"?: Database["public"]['Enums']["m2_fonte_dado"],"id"?: string,"logradouro_extraido"?: string | null,"nome_condominio"?: string | null,"numero_extraido"?: number | null,"planta_id"?: string | null,"preco_pedido"?: number | null,"predio_id"?: string | null,"quartos"?: number | null,"status_casamento"?: Database["public"]['Enums']["m2_status_casamento"],"url"?: string,"vagas"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_anuncios_execucao_id_fkey"
      columns: ["execucao_id"]
isOneToOne: false
      referencedRelation: "m2_execucoes_ingestao"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_anuncios_planta_id_fkey"
      columns: ["planta_id"]
isOneToOne: false
      referencedRelation: "m2_plantas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_anuncios_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_assinaturas": {
                  Row: {
                    "asaas_assinatura_id": string | null,"asaas_checkout_id": string | null,"asaas_cliente_id": string | null,"atualizado_em": string,"cancelada_em": string | null,"cliente_id": string,"criado_em": string,"id": string,"pago_ate": string | null,"pro_ate": string | null,"situacao": Database["public"]['Enums']["m2_situacao_assinatura"],"valor": number
                  }
                  ComputedFields: never
                  Insert: {
                    "asaas_assinatura_id"?: string | null,"asaas_checkout_id"?: string | null,"asaas_cliente_id"?: string | null,"atualizado_em"?: string,"cancelada_em"?: string | null,"cliente_id": string,"criado_em"?: string,"id"?: string,"pago_ate"?: string | null,"pro_ate"?: string | null,"situacao"?: Database["public"]['Enums']["m2_situacao_assinatura"],"valor": number
                  }
                  Update: {
                    "asaas_assinatura_id"?: string | null,"asaas_checkout_id"?: string | null,"asaas_cliente_id"?: string | null,"atualizado_em"?: string,"cancelada_em"?: string | null,"cliente_id"?: string,"criado_em"?: string,"id"?: string,"pago_ate"?: string | null,"pro_ate"?: string | null,"situacao"?: Database["public"]['Enums']["m2_situacao_assinatura"],"valor"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_assinaturas_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "m2_clientes"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_bairros": {
                  Row: {
                    "ativo": boolean,"atualizado_em": string,"criado_em": string,"id": number,"nome": string,"padroes_nome": (string)[],"prefixos_cep": (string)[],"quadras": (string)[],"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"atualizado_em"?: string,"criado_em"?: string,"id"?: never,"nome": string,"padroes_nome": (string)[],"prefixos_cep": (string)[],"quadras"?: (string)[],"slug": string
                  }
                  Update: {
                    "ativo"?: boolean,"atualizado_em"?: string,"criado_em"?: string,"id"?: never,"nome"?: string,"padroes_nome"?: (string)[],"prefixos_cep"?: (string)[],"quadras"?: (string)[],"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                },"m2_calculos": {
                  Row: {
                    "cliente_id": string,"criado_em": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cliente_id": string,"criado_em"?: string,"id"?: string
                  }
                  Update: {
                    "cliente_id"?: string,"criado_em"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_calculos_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "m2_clientes"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_calibracoes": {
                  Row: {
                    "anuncios_ids": (string)[],"area_privativa": number | null,"autor": string,"criado_em": string,"editais_ids": (string)[],"fator": number | null,"fonte": Database["public"]['Enums']["m2_fonte_dado"],"id": string,"observacao": string | null,"planta_id": string,"selo": Database["public"]['Enums']["m2_selo_area"],"vagas_inclusas": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "anuncios_ids"?: (string)[],"area_privativa"?: number | null,"autor": string,"criado_em"?: string,"editais_ids"?: (string)[],"fator"?: number | null,"fonte": Database["public"]['Enums']["m2_fonte_dado"],"id"?: string,"observacao"?: string | null,"planta_id": string,"selo": Database["public"]['Enums']["m2_selo_area"],"vagas_inclusas"?: number | null
                  }
                  Update: {
                    "anuncios_ids"?: (string)[],"area_privativa"?: number | null,"autor"?: string,"criado_em"?: string,"editais_ids"?: (string)[],"fator"?: number | null,"fonte"?: Database["public"]['Enums']["m2_fonte_dado"],"id"?: string,"observacao"?: string | null,"planta_id"?: string,"selo"?: Database["public"]['Enums']["m2_selo_area"],"vagas_inclusas"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_calibracoes_planta_id_fkey"
      columns: ["planta_id"]
isOneToOne: false
      referencedRelation: "m2_plantas"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_cargas_vizinhanca": {
                  Row: {
                    "atualizado_em": string,"carga": string,"criado_em": string,"fonte": Database["public"]['Enums']["m2_fonte_vizinhanca"],"linhas": number,"referencia": string,"registros": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "atualizado_em"?: string,"carga": string,"criado_em"?: string,"fonte": Database["public"]['Enums']["m2_fonte_vizinhanca"],"linhas": number,"referencia": string,"registros"?: number | null
                  }
                  Update: {
                    "atualizado_em"?: string,"carga"?: string,"criado_em"?: string,"fonte"?: Database["public"]['Enums']["m2_fonte_vizinhanca"],"linhas"?: number,"referencia"?: string,"registros"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"m2_censo_setores": {
                  Row: {
                    "apartamentos": number | null,"atualizado_em": string,"cd_setor": string,"criado_em": string,"domicilios": number | null,"domicilios_ocupados": number | null,"latitude": number | null,"longitude": number | null,"moradores": number | null,"moradores_60_mais": number | null,"moradores_ate_14": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "apartamentos"?: number | null,"atualizado_em"?: string,"cd_setor": string,"criado_em"?: string,"domicilios"?: number | null,"domicilios_ocupados"?: number | null,"latitude"?: number | null,"longitude"?: number | null,"moradores"?: number | null,"moradores_60_mais"?: number | null,"moradores_ate_14"?: number | null
                  }
                  Update: {
                    "apartamentos"?: number | null,"atualizado_em"?: string,"cd_setor"?: string,"criado_em"?: string,"domicilios"?: number | null,"domicilios_ocupados"?: number | null,"latitude"?: number | null,"longitude"?: number | null,"moradores"?: number | null,"moradores_60_mais"?: number | null,"moradores_ate_14"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"m2_chaves_api": {
                  Row: {
                    "ativa": boolean,"atualizado_em": string,"criada_por": string,"criado_em": string,"hash_chave": string,"id": string,"nome": string,"prefixo": string,"ultimo_uso_em": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ativa"?: boolean,"atualizado_em"?: string,"criada_por": string,"criado_em"?: string,"hash_chave": string,"id"?: string,"nome": string,"prefixo": string,"ultimo_uso_em"?: string | null
                  }
                  Update: {
                    "ativa"?: boolean,"atualizado_em"?: string,"criada_por"?: string,"criado_em"?: string,"hash_chave"?: string,"id"?: string,"nome"?: string,"prefixo"?: string,"ultimo_uso_em"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_chaves_api_criada_por_fkey"
      columns: ["criada_por"]
isOneToOne: false
      referencedRelation: "m2_perfis"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_clientes": {
                  Row: {
                    "atualizado_em": string,"bloqueado_em": string | null,"categoria": Database["public"]['Enums']["m2_categoria_cliente"],"creci": string | null,"creci_uf": string | null,"criado_em": string,"email": string,"google_sub": string,"id": string,"nome": string | null,"quer_premium_em": string | null,"telefone": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "atualizado_em"?: string,"bloqueado_em"?: string | null,"categoria"?: Database["public"]['Enums']["m2_categoria_cliente"],"creci"?: string | null,"creci_uf"?: string | null,"criado_em"?: string,"email": string,"google_sub": string,"id"?: string,"nome"?: string | null,"quer_premium_em"?: string | null,"telefone"?: string | null
                  }
                  Update: {
                    "atualizado_em"?: string,"bloqueado_em"?: string | null,"categoria"?: Database["public"]['Enums']["m2_categoria_cliente"],"creci"?: string | null,"creci_uf"?: string | null,"criado_em"?: string,"email"?: string,"google_sub"?: string,"id"?: string,"nome"?: string | null,"quer_premium_em"?: string | null,"telefone"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"m2_cobertura_bairros": {
                  Row: {
                    "bairro_id": number,"calculado_em": string,"criado_em": string,"id": string,"pct_cobertura": number,"vendas_24m": number,"vendas_calibrada": number,"vendas_confirmada": number,"vendas_estimada": number,"vendas_indicativa": number,"vendas_sem_dado": number
                  }
                  ComputedFields: never
                  Insert: {
                    "bairro_id": number,"calculado_em"?: string,"criado_em"?: string,"id"?: string,"pct_cobertura": number,"vendas_24m": number,"vendas_calibrada": number,"vendas_confirmada": number,"vendas_estimada": number,"vendas_indicativa": number,"vendas_sem_dado": number
                  }
                  Update: {
                    "bairro_id"?: number,"calculado_em"?: string,"criado_em"?: string,"id"?: string,"pct_cobertura"?: number,"vendas_24m"?: number,"vendas_calibrada"?: number,"vendas_confirmada"?: number,"vendas_estimada"?: number,"vendas_indicativa"?: number,"vendas_sem_dado"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_cobertura_bairros_bairro_id_fkey"
      columns: ["bairro_id"]
isOneToOne: false
      referencedRelation: "m2_bairros"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_comercios": {
                  Row: {
                    "carga": string,"criado_em": string,"grupo": Database["public"]['Enums']["m2_grupo_comercio"],"id": string,"latitude": number,"longitude": number,"metodo": Database["public"]['Enums']["m2_censo_metodo"],"nome": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "carga": string,"criado_em"?: string,"grupo": Database["public"]['Enums']["m2_grupo_comercio"],"id"?: string,"latitude": number,"longitude": number,"metodo": Database["public"]['Enums']["m2_censo_metodo"],"nome"?: string | null
                  }
                  Update: {
                    "carga"?: string,"criado_em"?: string,"grupo"?: Database["public"]['Enums']["m2_grupo_comercio"],"id"?: string,"latitude"?: number,"longitude"?: number,"metodo"?: Database["public"]['Enums']["m2_censo_metodo"],"nome"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"m2_contas_internas": {
                  Row: {
                    "cliente_id": string,"criado_em": string,"motivo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cliente_id": string,"criado_em"?: string,"motivo"?: string
                  }
                  Update: {
                    "cliente_id"?: string,"criado_em"?: string,"motivo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_contas_internas_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: true
      referencedRelation: "m2_clientes"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_editais_leilao": {
                  Row: {
                    "area_comum": number | null,"area_privativa": number | null,"area_total": number | null,"atualizado_em": string,"cartorio": string | null,"casado_manual": boolean,"coletado_em": string,"complemento_extraido": string | null,"criado_em": string,"data_leilao": string | null,"dominio": string,"execucao_id": string,"fracao_ideal": number | null,"id": string,"logradouro_extraido": string | null,"matricula": string | null,"numero_extraido": number | null,"origem_documento": string,"predio_id": string | null,"status_casamento": Database["public"]['Enums']["m2_status_casamento_edital"],"unidade_id": string | null,"url": string,"url_documento": string | null,"vagas": number | null,"vagas_vinculadas_area": boolean | null,"valor_avaliacao": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "area_comum"?: number | null,"area_privativa"?: number | null,"area_total"?: number | null,"atualizado_em"?: string,"cartorio"?: string | null,"casado_manual"?: boolean,"coletado_em"?: string,"complemento_extraido"?: string | null,"criado_em"?: string,"data_leilao"?: string | null,"dominio": string,"execucao_id": string,"fracao_ideal"?: number | null,"id"?: string,"logradouro_extraido"?: string | null,"matricula"?: string | null,"numero_extraido"?: number | null,"origem_documento": string,"predio_id"?: string | null,"status_casamento"?: Database["public"]['Enums']["m2_status_casamento_edital"],"unidade_id"?: string | null,"url": string,"url_documento"?: string | null,"vagas"?: number | null,"vagas_vinculadas_area"?: boolean | null,"valor_avaliacao"?: number | null
                  }
                  Update: {
                    "area_comum"?: number | null,"area_privativa"?: number | null,"area_total"?: number | null,"atualizado_em"?: string,"cartorio"?: string | null,"casado_manual"?: boolean,"coletado_em"?: string,"complemento_extraido"?: string | null,"criado_em"?: string,"data_leilao"?: string | null,"dominio"?: string,"execucao_id"?: string,"fracao_ideal"?: number | null,"id"?: string,"logradouro_extraido"?: string | null,"matricula"?: string | null,"numero_extraido"?: number | null,"origem_documento"?: string,"predio_id"?: string | null,"status_casamento"?: Database["public"]['Enums']["m2_status_casamento_edital"],"unidade_id"?: string | null,"url"?: string,"url_documento"?: string | null,"vagas"?: number | null,"vagas_vinculadas_area"?: boolean | null,"valor_avaliacao"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_editais_leilao_execucao_id_fkey"
      columns: ["execucao_id"]
isOneToOne: false
      referencedRelation: "m2_execucoes_ingestao"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_editais_leilao_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_editais_leilao_unidade_id_fkey"
      columns: ["unidade_id"]
isOneToOne: false
      referencedRelation: "m2_unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_escolas": {
                  Row: {
                    "carga": string,"co_entidade": number,"criado_em": string,"fundamental": boolean,"id": string,"infantil": boolean,"latitude": number,"longitude": number,"medio": boolean,"metodo": Database["public"]['Enums']["m2_censo_metodo"],"nome": string,"rede": Database["public"]['Enums']["m2_rede_escola"]
                  }
                  ComputedFields: never
                  Insert: {
                    "carga": string,"co_entidade": number,"criado_em"?: string,"fundamental": boolean,"id"?: string,"infantil": boolean,"latitude": number,"longitude": number,"medio": boolean,"metodo": Database["public"]['Enums']["m2_censo_metodo"],"nome": string,"rede": Database["public"]['Enums']["m2_rede_escola"]
                  }
                  Update: {
                    "carga"?: string,"co_entidade"?: number,"criado_em"?: string,"fundamental"?: boolean,"id"?: string,"infantil"?: boolean,"latitude"?: number,"longitude"?: number,"medio"?: boolean,"metodo"?: Database["public"]['Enums']["m2_censo_metodo"],"nome"?: string,"rede"?: Database["public"]['Enums']["m2_rede_escola"]
                  }
                  Relationships: [
                    
                  ]
                },"m2_eventos_asaas": {
                  Row: {
                    "assinatura_asaas_id": string | null,"assinatura_id": string | null,"checkout_id": string | null,"cliente_asaas_id": string | null,"criado_em": string,"id": string,"referencia": string | null,"resultado": string | null,"tipo": string,"vencimento": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assinatura_asaas_id"?: string | null,"assinatura_id"?: string | null,"checkout_id"?: string | null,"cliente_asaas_id"?: string | null,"criado_em"?: string,"id": string,"referencia"?: string | null,"resultado"?: string | null,"tipo": string,"vencimento"?: string | null
                  }
                  Update: {
                    "assinatura_asaas_id"?: string | null,"assinatura_id"?: string | null,"checkout_id"?: string | null,"cliente_asaas_id"?: string | null,"criado_em"?: string,"id"?: string,"referencia"?: string | null,"resultado"?: string | null,"tipo"?: string,"vencimento"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_eventos_asaas_assinatura_id_fkey"
      columns: ["assinatura_id"]
isOneToOne: false
      referencedRelation: "m2_assinaturas"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_execucoes_ingestao": {
                  Row: {
                    "arquivo_hash": string | null,"arquivo_url": string | null,"atualizado_em": string,"caminho_storage": string | null,"concluida_em": string | null,"creditos_firecrawl": number | null,"criado_em": string,"fonte": Database["public"]['Enums']["m2_fonte_dado"],"id": string,"iniciada_em": string,"linhas_descartadas": number,"linhas_gravadas": number,"linhas_lidas": number,"mensagem_erro": string | null,"referencia": string | null,"rotina": string,"status": Database["public"]['Enums']["m2_status_execucao"]
                  }
                  ComputedFields: never
                  Insert: {
                    "arquivo_hash"?: string | null,"arquivo_url"?: string | null,"atualizado_em"?: string,"caminho_storage"?: string | null,"concluida_em"?: string | null,"creditos_firecrawl"?: number | null,"criado_em"?: string,"fonte": Database["public"]['Enums']["m2_fonte_dado"],"id"?: string,"iniciada_em"?: string,"linhas_descartadas"?: number,"linhas_gravadas"?: number,"linhas_lidas"?: number,"mensagem_erro"?: string | null,"referencia"?: string | null,"rotina": string,"status"?: Database["public"]['Enums']["m2_status_execucao"]
                  }
                  Update: {
                    "arquivo_hash"?: string | null,"arquivo_url"?: string | null,"atualizado_em"?: string,"caminho_storage"?: string | null,"concluida_em"?: string | null,"creditos_firecrawl"?: number | null,"criado_em"?: string,"fonte"?: Database["public"]['Enums']["m2_fonte_dado"],"id"?: string,"iniciada_em"?: string,"linhas_descartadas"?: number,"linhas_gravadas"?: number,"linhas_lidas"?: number,"mensagem_erro"?: string | null,"referencia"?: string | null,"rotina"?: string,"status"?: Database["public"]['Enums']["m2_status_execucao"]
                  }
                  Relationships: [
                    
                  ]
                },"m2_fatores_referencia": {
                  Row: {
                    "atualizado_em": string,"bairro_id": number | null,"calculado_em": string,"criado_em": string,"decada_construcao": number | null,"fator_mediano": number,"fator_p25": number,"fator_p75": number,"id": string,"qtd_plantas": number,"vagas_cadastro_proprio": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "atualizado_em"?: string,"bairro_id"?: number | null,"calculado_em"?: string,"criado_em"?: string,"decada_construcao"?: number | null,"fator_mediano": number,"fator_p25": number,"fator_p75": number,"id"?: string,"qtd_plantas": number,"vagas_cadastro_proprio": boolean
                  }
                  Update: {
                    "atualizado_em"?: string,"bairro_id"?: number | null,"calculado_em"?: string,"criado_em"?: string,"decada_construcao"?: number | null,"fator_mediano"?: number,"fator_p25"?: number,"fator_p75"?: number,"id"?: string,"qtd_plantas"?: number,"vagas_cadastro_proprio"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_fatores_referencia_bairro_id_fkey"
      columns: ["bairro_id"]
isOneToOne: false
      referencedRelation: "m2_bairros"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_fila_calibracao": {
                  Row: {
                    "atualizado_em": string,"cliente_id": string | null,"coletado_em": string | null,"criado_em": string,"entrou_em": string,"execucao_id": string | null,"predio_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "atualizado_em"?: string,"cliente_id"?: string | null,"coletado_em"?: string | null,"criado_em"?: string,"entrou_em"?: string,"execucao_id"?: string | null,"predio_id": string,"status"?: string
                  }
                  Update: {
                    "atualizado_em"?: string,"cliente_id"?: string | null,"coletado_em"?: string | null,"criado_em"?: string,"entrou_em"?: string,"execucao_id"?: string | null,"predio_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_fila_calibracao_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "m2_clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_fila_calibracao_execucao_id_fkey"
      columns: ["execucao_id"]
isOneToOne: false
      referencedRelation: "m2_execucoes_ingestao"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_fila_calibracao_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: true
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_ipca": {
                  Row: {
                    "atualizado_em": string,"criado_em": string,"indice": number,"mes": string,"variacao_pct": number
                  }
                  ComputedFields: never
                  Insert: {
                    "atualizado_em"?: string,"criado_em"?: string,"indice": number,"mes": string,"variacao_pct": number
                  }
                  Update: {
                    "atualizado_em"?: string,"criado_em"?: string,"indice"?: number,"mes"?: string,"variacao_pct"?: number
                  }
                  Relationships: [
                    
                  ]
                },"m2_oauth_clientes": {
                  Row: {
                    "criado_em": string,"id": string,"nome": string,"redirect_uris": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "criado_em"?: string,"id"?: string,"nome": string,"redirect_uris": (string)[]
                  }
                  Update: {
                    "criado_em"?: string,"id"?: string,"nome"?: string,"redirect_uris"?: (string)[]
                  }
                  Relationships: [
                    
                  ]
                },"m2_oauth_codigos": {
                  Row: {
                    "cliente_id": string,"code_challenge": string,"codigo_hash": string,"criado_em": string,"expira_em": string,"oauth_cliente_id": string,"redirect_uri": string,"token_id": string | null,"usado_em": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cliente_id": string,"code_challenge": string,"codigo_hash": string,"criado_em"?: string,"expira_em": string,"oauth_cliente_id": string,"redirect_uri": string,"token_id"?: string | null,"usado_em"?: string | null
                  }
                  Update: {
                    "cliente_id"?: string,"code_challenge"?: string,"codigo_hash"?: string,"criado_em"?: string,"expira_em"?: string,"oauth_cliente_id"?: string,"redirect_uri"?: string,"token_id"?: string | null,"usado_em"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_oauth_codigos_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "m2_clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_oauth_codigos_oauth_cliente_id_fkey"
      columns: ["oauth_cliente_id"]
isOneToOne: false
      referencedRelation: "m2_oauth_clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_oauth_codigos_token_id_fkey"
      columns: ["token_id"]
isOneToOne: false
      referencedRelation: "m2_tokens_mcp"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_ocorrencias_predio": {
                  Row: {
                    "carga": string,"criado_em": string,"furtos": number,"furtos_celular": number,"furtos_veiculo": number,"predio_id": string,"roubos": number,"roubos_celular": number,"roubos_veiculo": number
                  }
                  ComputedFields: never
                  Insert: {
                    "carga": string,"criado_em"?: string,"furtos": number,"furtos_celular": number,"furtos_veiculo": number,"predio_id": string,"roubos": number,"roubos_celular": number,"roubos_veiculo": number
                  }
                  Update: {
                    "carga"?: string,"criado_em"?: string,"furtos"?: number,"furtos_celular"?: number,"furtos_veiculo"?: number,"predio_id"?: string,"roubos"?: number,"roubos_celular"?: number,"roubos_veiculo"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_ocorrencias_predio_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_perfis": {
                  Row: {
                    "ativo": boolean,"atualizado_em": string,"criado_em": string,"email": string,"id": string,"papel": Database["public"]['Enums']["m2_papel_usuario"]
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"atualizado_em"?: string,"criado_em"?: string,"email": string,"id": string,"papel"?: Database["public"]['Enums']["m2_papel_usuario"]
                  }
                  Update: {
                    "ativo"?: boolean,"atualizado_em"?: string,"criado_em"?: string,"email"?: string,"id"?: string,"papel"?: Database["public"]['Enums']["m2_papel_usuario"]
                  }
                  Relationships: [
                    
                  ]
                },"m2_plantas": {
                  Row: {
                    "area_iptu_referencia": number,"area_privativa": number | null,"atualizado_em": string,"criado_em": string,"especial": boolean,"faixa_erro_pct": number | null,"fator": number | null,"fonte_area": Database["public"]['Enums']["m2_fonte_dado"] | null,"id": string,"motivo_revisao": Database["public"]['Enums']["m2_motivo_revisao"] | null,"predio_id": string,"qtd_unidades": number,"quartos": number | null,"revisao_pendente": boolean,"selo": Database["public"]['Enums']["m2_selo_area"],"vagas_inclusas": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "area_iptu_referencia": number,"area_privativa"?: number | null,"atualizado_em"?: string,"criado_em"?: string,"especial"?: boolean,"faixa_erro_pct"?: number | null,"fator"?: number | null,"fonte_area"?: Database["public"]['Enums']["m2_fonte_dado"] | null,"id"?: string,"motivo_revisao"?: Database["public"]['Enums']["m2_motivo_revisao"] | null,"predio_id": string,"qtd_unidades": number,"quartos"?: number | null,"revisao_pendente"?: boolean,"selo"?: Database["public"]['Enums']["m2_selo_area"],"vagas_inclusas"?: number | null
                  }
                  Update: {
                    "area_iptu_referencia"?: number,"area_privativa"?: number | null,"atualizado_em"?: string,"criado_em"?: string,"especial"?: boolean,"faixa_erro_pct"?: number | null,"fator"?: number | null,"fonte_area"?: Database["public"]['Enums']["m2_fonte_dado"] | null,"id"?: string,"motivo_revisao"?: Database["public"]['Enums']["m2_motivo_revisao"] | null,"predio_id"?: string,"qtd_unidades"?: number,"quartos"?: number | null,"revisao_pendente"?: boolean,"selo"?: Database["public"]['Enums']["m2_selo_area"],"vagas_inclusas"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_plantas_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_predios": {
                  Row: {
                    "ano_construcao": number | null,"atualizado_em": string,"bairro_id": number,"busca_nome_em": string | null,"censo_metodo": Database["public"]['Enums']["m2_censo_metodo"] | null,"censo_setor": string | null,"cep": string,"chave_predio": string,"criado_em": string,"exercicio_iptu": number,"fator_predio": number | null,"id": string,"latitude": number | null,"logradouro": string,"longitude": number | null,"numero": number | null,"numero_condominio": string,"numeros_imovel": (number)[],"padrao_iptu": string | null,"prioridade_coleta": number,"qtd_pavimentos": number | null,"quadra": string,"setor": string,"total_unidades_residenciais": number,"ultima_coleta_em": string | null,"ultima_coleta_leilao_em": string | null,"vagas_cadastro_proprio": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "ano_construcao"?: number | null,"atualizado_em"?: string,"bairro_id": number,"busca_nome_em"?: string | null,"censo_metodo"?: Database["public"]['Enums']["m2_censo_metodo"] | null,"censo_setor"?: string | null,"cep": string,"chave_predio": string,"criado_em"?: string,"exercicio_iptu": number,"fator_predio"?: number | null,"id"?: string,"latitude"?: number | null,"logradouro": string,"longitude"?: number | null,"numero"?: number | null,"numero_condominio": string,"numeros_imovel"?: (number)[],"padrao_iptu"?: string | null,"prioridade_coleta"?: number,"qtd_pavimentos"?: number | null,"quadra": string,"setor": string,"total_unidades_residenciais"?: number,"ultima_coleta_em"?: string | null,"ultima_coleta_leilao_em"?: string | null,"vagas_cadastro_proprio"?: boolean
                  }
                  Update: {
                    "ano_construcao"?: number | null,"atualizado_em"?: string,"bairro_id"?: number,"busca_nome_em"?: string | null,"censo_metodo"?: Database["public"]['Enums']["m2_censo_metodo"] | null,"censo_setor"?: string | null,"cep"?: string,"chave_predio"?: string,"criado_em"?: string,"exercicio_iptu"?: number,"fator_predio"?: number | null,"id"?: string,"latitude"?: number | null,"logradouro"?: string,"longitude"?: number | null,"numero"?: number | null,"numero_condominio"?: string,"numeros_imovel"?: (number)[],"padrao_iptu"?: string | null,"prioridade_coleta"?: number,"qtd_pavimentos"?: number | null,"quadra"?: string,"setor"?: string,"total_unidades_residenciais"?: number,"ultima_coleta_em"?: string | null,"ultima_coleta_leilao_em"?: string | null,"vagas_cadastro_proprio"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_predios_bairro_id_fkey"
      columns: ["bairro_id"]
isOneToOne: false
      referencedRelation: "m2_bairros"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_predios_censo_setor_fkey"
      columns: ["censo_setor"]
isOneToOne: false
      referencedRelation: "m2_censo_setores"
      referencedColumns: ["cd_setor"]
    }
                  ]
                },"m2_predios_conferidos": {
                  Row: {
                    "ano_fim": number | null,"ano_inicio": number,"atualizado_em": string,"autoria": string,"criado_em": string,"fonte": string,"nome": string,"predio_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ano_fim"?: number | null,"ano_inicio": number,"atualizado_em"?: string,"autoria": string,"criado_em"?: string,"fonte": string,"nome": string,"predio_id": string
                  }
                  Update: {
                    "ano_fim"?: number | null,"ano_inicio"?: number,"atualizado_em"?: string,"autoria"?: string,"criado_em"?: string,"fonte"?: string,"nome"?: string,"predio_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_predios_conferidos_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: true
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_relatorios": {
                  Row: {
                    "apagado_em": string | null,"cliente_id": string,"codigo": string,"corretor": NonNullable<Json>,"criado_em": string,"dados": NonNullable<Json>,"id": string,"planta_id": string | null,"preco_pedido": number | null,"predio_id": string,"preparado_para": string | null,"publico": Database["public"]['Enums']["m2_publico_relatorio"],"unidade": string | null,"versao": number
                  }
                  ComputedFields: never
                  Insert: {
                    "apagado_em"?: string | null,"cliente_id": string,"codigo": string,"corretor": NonNullable<Json>,"criado_em"?: string,"dados": NonNullable<Json>,"id"?: string,"planta_id"?: string | null,"preco_pedido"?: number | null,"predio_id": string,"preparado_para"?: string | null,"publico": Database["public"]['Enums']["m2_publico_relatorio"],"unidade"?: string | null,"versao"?: number
                  }
                  Update: {
                    "apagado_em"?: string | null,"cliente_id"?: string,"codigo"?: string,"corretor"?: NonNullable<Json>,"criado_em"?: string,"dados"?: NonNullable<Json>,"id"?: string,"planta_id"?: string | null,"preco_pedido"?: number | null,"predio_id"?: string,"preparado_para"?: string | null,"publico"?: Database["public"]['Enums']["m2_publico_relatorio"],"unidade"?: string | null,"versao"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_relatorios_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "m2_clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_relatorios_planta_id_fkey"
      columns: ["planta_id"]
isOneToOne: false
      referencedRelation: "m2_plantas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_relatorios_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_testes_site": {
                  Row: {
                    "criado_em": string,"ip_hash": string,"predio_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "criado_em"?: string,"ip_hash": string,"predio_id": string
                  }
                  Update: {
                    "criado_em"?: string,"ip_hash"?: string,"predio_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_testes_site_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_tokens_mcp": {
                  Row: {
                    "cliente_id": string,"criado_em": string,"hash_token": string,"id": string,"oauth_cliente_id": string | null,"prefixo": string,"revogado_em": string | null,"ui_cliente": string | null,"ultimo_uso_em": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cliente_id": string,"criado_em"?: string,"hash_token": string,"id"?: string,"oauth_cliente_id"?: string | null,"prefixo": string,"revogado_em"?: string | null,"ui_cliente"?: string | null,"ultimo_uso_em"?: string | null
                  }
                  Update: {
                    "cliente_id"?: string,"criado_em"?: string,"hash_token"?: string,"id"?: string,"oauth_cliente_id"?: string | null,"prefixo"?: string,"revogado_em"?: string | null,"ui_cliente"?: string | null,"ultimo_uso_em"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_tokens_mcp_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "m2_clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_tokens_mcp_oauth_cliente_id_fkey"
      columns: ["oauth_cliente_id"]
isOneToOne: false
      referencedRelation: "m2_oauth_clientes"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_tombamentos_predio": {
                  Row: {
                    "carga": string,"condephaat_ano": number | null,"condephaat_resolucao": string | null,"conpresp_ano": number | null,"conpresp_resolucao": string | null,"criado_em": string,"identificador": number,"iphan_ano": number | null,"iphan_resolucao": string | null,"link": string | null,"predio_id": string,"situacao": string
                  }
                  ComputedFields: never
                  Insert: {
                    "carga": string,"condephaat_ano"?: number | null,"condephaat_resolucao"?: string | null,"conpresp_ano"?: number | null,"conpresp_resolucao"?: string | null,"criado_em"?: string,"identificador": number,"iphan_ano"?: number | null,"iphan_resolucao"?: string | null,"link"?: string | null,"predio_id": string,"situacao": string
                  }
                  Update: {
                    "carga"?: string,"condephaat_ano"?: number | null,"condephaat_resolucao"?: string | null,"conpresp_ano"?: number | null,"conpresp_resolucao"?: string | null,"criado_em"?: string,"identificador"?: number,"iphan_ano"?: number | null,"iphan_resolucao"?: string | null,"link"?: string | null,"predio_id"?: string,"situacao"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_tombamentos_predio_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_transacoes": {
                  Row: {
                    "area_construida_guia": number | null,"atualizado_em": string,"bairro_id": number,"base_calculo": number | null,"cartorio": string | null,"cep": string | null,"complemento": string | null,"criado_em": string,"data_transacao": string,"eh_compra_venda": boolean,"execucao_id": string,"fracao_ideal_guia": number | null,"hash_linha": string,"id": string,"logradouro": string,"matricula": string | null,"mes_referencia": string,"natureza": string,"numero": number | null,"origem_bairro": Database["public"]['Enums']["m2_origem_bairro"],"predio_id": string | null,"proporcao_transmitida": number | null,"sql": string,"tipo_financiamento": string | null,"unidade_id": string | null,"unidade_sem_cadastro_proprio": boolean,"uso_iptu_guia": string | null,"valor_declarado": number,"valor_financiado": number,"valor_venal_referencia": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "area_construida_guia"?: number | null,"atualizado_em"?: string,"bairro_id": number,"base_calculo"?: number | null,"cartorio"?: string | null,"cep"?: string | null,"complemento"?: string | null,"criado_em"?: string,"data_transacao": string,"eh_compra_venda": boolean,"execucao_id": string,"fracao_ideal_guia"?: number | null,"hash_linha": string,"id"?: string,"logradouro": string,"matricula"?: string | null,"mes_referencia": string,"natureza": string,"numero"?: number | null,"origem_bairro": Database["public"]['Enums']["m2_origem_bairro"],"predio_id"?: string | null,"proporcao_transmitida"?: number | null,"sql": string,"tipo_financiamento"?: string | null,"unidade_id"?: string | null,"unidade_sem_cadastro_proprio"?: boolean,"uso_iptu_guia"?: string | null,"valor_declarado": number,"valor_financiado"?: number,"valor_venal_referencia"?: number | null
                  }
                  Update: {
                    "area_construida_guia"?: number | null,"atualizado_em"?: string,"bairro_id"?: number,"base_calculo"?: number | null,"cartorio"?: string | null,"cep"?: string | null,"complemento"?: string | null,"criado_em"?: string,"data_transacao"?: string,"eh_compra_venda"?: boolean,"execucao_id"?: string,"fracao_ideal_guia"?: number | null,"hash_linha"?: string,"id"?: string,"logradouro"?: string,"matricula"?: string | null,"mes_referencia"?: string,"natureza"?: string,"numero"?: number | null,"origem_bairro"?: Database["public"]['Enums']["m2_origem_bairro"],"predio_id"?: string | null,"proporcao_transmitida"?: number | null,"sql"?: string,"tipo_financiamento"?: string | null,"unidade_id"?: string | null,"unidade_sem_cadastro_proprio"?: boolean,"uso_iptu_guia"?: string | null,"valor_declarado"?: number,"valor_financiado"?: number,"valor_venal_referencia"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_transacoes_bairro_id_fkey"
      columns: ["bairro_id"]
isOneToOne: false
      referencedRelation: "m2_bairros"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_transacoes_execucao_id_fkey"
      columns: ["execucao_id"]
isOneToOne: false
      referencedRelation: "m2_execucoes_ingestao"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_transacoes_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_transacoes_unidade_id_fkey"
      columns: ["unidade_id"]
isOneToOne: false
      referencedRelation: "m2_unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_unidades": {
                  Row: {
                    "andar_inferido": number | null,"area_construida": number,"atualizado_em": string,"complemento": string | null,"criado_em": string,"fracao_ideal": number | null,"id": string,"planta_id": string | null,"predio_id": string,"sql": string,"tipo_unidade": Database["public"]['Enums']["m2_tipo_unidade"],"uso_iptu": string
                  }
                  ComputedFields: never
                  Insert: {
                    "andar_inferido"?: number | null,"area_construida": number,"atualizado_em"?: string,"complemento"?: string | null,"criado_em"?: string,"fracao_ideal"?: number | null,"id"?: string,"planta_id"?: string | null,"predio_id": string,"sql": string,"tipo_unidade": Database["public"]['Enums']["m2_tipo_unidade"],"uso_iptu": string
                  }
                  Update: {
                    "andar_inferido"?: number | null,"area_construida"?: number,"atualizado_em"?: string,"complemento"?: string | null,"criado_em"?: string,"fracao_ideal"?: number | null,"id"?: string,"planta_id"?: string | null,"predio_id"?: string,"sql"?: string,"tipo_unidade"?: Database["public"]['Enums']["m2_tipo_unidade"],"uso_iptu"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_unidades_planta_id_fkey"
      columns: ["planta_id"]
isOneToOne: false
      referencedRelation: "m2_plantas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_unidades_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_uso_mcp": {
                  Row: {
                    "chamadas": number,"criado_em": string,"janela": string,"token_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chamadas"?: number,"criado_em"?: string,"janela": string,"token_id": string
                  }
                  Update: {
                    "chamadas"?: number,"criado_em"?: string,"janela"?: string,"token_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_uso_mcp_token_id_fkey"
      columns: ["token_id"]
isOneToOne: false
      referencedRelation: "m2_tokens_mcp"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_vendas_consolidadas": {
                  Row: {
                    "area_privativa": number | null,"atualizado_em": string,"criado_em": string,"data_transacao": string,"fora_da_curva": boolean,"id": string,"m2_iptu": number,"m2_privativo": number | null,"marcado_manual": boolean,"planta_id": string | null,"predio_id": string,"qtd_vagas_separadas": number,"selo_area": Database["public"]['Enums']["m2_selo_area"],"transacao_apartamento_id": string,"transacoes_vagas_ids": (string)[],"unidade_id": string,"vagas_inclusas_area": number | null,"valor_apartamento": number,"valor_total": number,"valor_vagas": number
                  }
                  ComputedFields: never
                  Insert: {
                    "area_privativa"?: number | null,"atualizado_em"?: string,"criado_em"?: string,"data_transacao": string,"fora_da_curva"?: boolean,"id"?: string,"m2_iptu": number,"m2_privativo"?: number | null,"marcado_manual"?: boolean,"planta_id"?: string | null,"predio_id": string,"qtd_vagas_separadas"?: number,"selo_area": Database["public"]['Enums']["m2_selo_area"],"transacao_apartamento_id": string,"transacoes_vagas_ids"?: (string)[],"unidade_id": string,"vagas_inclusas_area"?: number | null,"valor_apartamento": number,"valor_total": number,"valor_vagas"?: number
                  }
                  Update: {
                    "area_privativa"?: number | null,"atualizado_em"?: string,"criado_em"?: string,"data_transacao"?: string,"fora_da_curva"?: boolean,"id"?: string,"m2_iptu"?: number,"m2_privativo"?: number | null,"marcado_manual"?: boolean,"planta_id"?: string | null,"predio_id"?: string,"qtd_vagas_separadas"?: number,"selo_area"?: Database["public"]['Enums']["m2_selo_area"],"transacao_apartamento_id"?: string,"transacoes_vagas_ids"?: (string)[],"unidade_id"?: string,"vagas_inclusas_area"?: number | null,"valor_apartamento"?: number,"valor_total"?: number,"valor_vagas"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "m2_vendas_consolidadas_planta_id_fkey"
      columns: ["planta_id"]
isOneToOne: false
      referencedRelation: "m2_plantas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_vendas_consolidadas_predio_id_fkey"
      columns: ["predio_id"]
isOneToOne: false
      referencedRelation: "m2_predios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_vendas_consolidadas_transacao_apartamento_id_fkey"
      columns: ["transacao_apartamento_id"]
isOneToOne: true
      referencedRelation: "m2_transacoes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "m2_vendas_consolidadas_unidade_id_fkey"
      columns: ["unidade_id"]
isOneToOne: false
      referencedRelation: "m2_unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"m2_vitrines_interessados": {
                  Row: {
                    "cidade": string | null,"criado_em": string,"email": string,"empresa_ou_creci": string | null,"id": string,"ip_hash": string,"mensagem": string | null,"nome": string,"origem_catalogo": string,"perfil": string,"quantidade_imoveis": string,"whatsapp": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cidade"?: string | null,"criado_em"?: string,"email": string,"empresa_ou_creci"?: string | null,"id"?: string,"ip_hash": string,"mensagem"?: string | null,"nome": string,"origem_catalogo": string,"perfil": string,"quantidade_imoveis": string,"whatsapp"?: string | null
                  }
                  Update: {
                    "cidade"?: string | null,"criado_em"?: string,"email"?: string,"empresa_ou_creci"?: string | null,"id"?: string,"ip_hash"?: string,"mensagem"?: string | null,"nome"?: string,"origem_catalogo"?: string,"perfil"?: string,"quantidade_imoveis"?: string,"whatsapp"?: string | null
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "m2_uso_bairros": {
                  Row: {
                    "bairro": string,"predios": number,"predios_mcp_na_fila": number,"predios_site_30d": number
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"m2_uso_resumo": {
                  Row: {
                    "chamadas_mcp_ainda_na_tabela": number | null,"conexoes": number | null,"conexoes_por_assistente": Json | null,"contas": number | null,"contas_ativas_30d": number | null,"contas_ativas_7d": number | null,"contas_conectadas": number | null,"contas_novas_7d": number | null,"gerado_em": string | null,"predios_mcp_na_fila": number | null,"predios_site_30d": number | null,"relatorios": number | null,"testes_site_30d": number | null,"visitantes_site_30d": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "m2_apaga_relatorio":
{ Args: { "p_cliente_id": string,"p_codigo": string }; Returns: boolean
                           },
"m2_apagar_cargas_inativas":
{ Args: { "p_fonte": Database["public"]['Enums']["m2_fonte_vizinhanca"],"p_limite": number }; Returns: number
                           },
"m2_aplica_evento_asaas":
{ Args: { "p_assinatura_asaas_id": string,"p_carencia_dias": number,"p_checkout_id": string,"p_cliente_asaas_id": string,"p_evento_id": string,"p_referencia": string,"p_tipo": string,"p_vencimento": string }; Returns: string
                           },
"m2_aplicar_calibracao_plantas":
{ Args: { "historico": Json,"plantas": Json }; Returns: number
                           },
"m2_assinatura_do_cliente":
{ Args: { "p_cliente_id": string }; Returns: {
              "asaas_assinatura_id": string,"assinatura_id": string,"cancelada_em": string,"categoria": Database["public"]['Enums']["m2_categoria_cliente"],"criado_em": string,"pago_ate": string,"pro_ate": string,"situacao": Database["public"]['Enums']["m2_situacao_assinatura"],"valor": number
            }[]
                           },
"m2_ativar_carga_vizinhanca":
{ Args: { "p_carga": string,"p_fonte": Database["public"]['Enums']["m2_fonte_vizinhanca"],"p_referencia": string,"p_registros"?: number }; Returns: number
                           },
"m2_atualizar_fator_predio":
{ Args: { "fatores": (number)[],"ids": (string)[] }; Returns: number
                           },
"m2_atualizar_prioridades":
{ Args: { "ids": (string)[],"prioridades": (number)[] }; Returns: number
                           },
"m2_bloqueia_cliente":
{ Args: { "p_bloquear": boolean,"p_cliente_id": string }; Returns: undefined
                           },
"m2_buscar_predio_por_endereco":
{ Args: { "limiar_similaridade"?: number,"limite"?: number,"minimo_guias_endereco"?: number,"texto": string }; Returns: {
              "ano_construcao": number,"bairro": string,"bairro_slug": string,"endereco": string,"endereco_vendas": string,"logradouro": string,"numero": number,"predio_id": string,"similaridade": number,"total_unidades": number
            }[]
                           },
"m2_buscar_rua":
{ Args: { "p_bairro_slug"?: string,"p_limiar"?: number,"p_limite"?: number,"p_texto": string }; Returns: {
              "bairro": string,"bairro_slug": string,"logradouro": string,"predios": number,"similaridade": number
            }[]
                           },
"m2_casar_anuncio":
{ Args: { "anuncio_id": string,"planta_id": string,"predio_id": string }; Returns: {
              "andar": number | null,
"area_privativa": number | null,
"area_privativa_max": number | null,
"area_privativa_min": number | null,
"atualizado_em": string,
"casado_manual": boolean,
"coletado_em": string,
"confianca_casamento": number | null,
"criado_em": string,
"dominio": string,
"execucao_id": string,
"finalidade": Database["public"]['Enums']["m2_finalidade_anuncio"] | null,
"fonte": Database["public"]['Enums']["m2_fonte_dado"],
"id": string,
"logradouro_extraido": string | null,
"nome_condominio": string | null,
"numero_extraido": number | null,
"planta_id": string | null,
"preco_pedido": number | null,
"predio_id": string | null,
"quartos": number | null,
"status_casamento": Database["public"]['Enums']["m2_status_casamento"],
"url": string,
"vagas": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "m2_anuncios"
        isOneToOne: true
        isSetofReturn: false
      } },
"m2_casar_edital":
{ Args: { "edital_id": string,"predio_id": string,"unidade_id": string }; Returns: {
              "area_comum": number | null,
"area_privativa": number | null,
"area_total": number | null,
"atualizado_em": string,
"cartorio": string | null,
"casado_manual": boolean,
"coletado_em": string,
"complemento_extraido": string | null,
"criado_em": string,
"data_leilao": string | null,
"dominio": string,
"execucao_id": string,
"fracao_ideal": number | null,
"id": string,
"logradouro_extraido": string | null,
"matricula": string | null,
"numero_extraido": number | null,
"origem_documento": string,
"predio_id": string | null,
"status_casamento": Database["public"]['Enums']["m2_status_casamento_edital"],
"unidade_id": string | null,
"url": string,
"url_documento": string | null,
"vagas": number | null,
"vagas_vinculadas_area": boolean | null,
"valor_avaliacao": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "m2_editais_leilao"
        isOneToOne: true
        isSetofReturn: false
      } },
"m2_categoria_efetiva":
{ Args: { "p_cliente_id": string }; Returns: Database["public"]['Enums']["m2_categoria_cliente"]
                           },
"m2_clientes_mcp":
{ Args: { "deslocamento": number,"limite": number }; Returns: {
              "bloqueado_em": string,"categoria": Database["public"]['Enums']["m2_categoria_cliente"],"chamadas_24h": number,"criado_em": string,"email": string,"id": string,"tokens_ativos": number,"total": number,"ultimo_uso_em": string
            }[]
                           },
"m2_cobertura_atual":
{ Args: Record<PropertyKey, never>; Returns: {
              "bairro_id": number,"bairro_nome": string,"calculado_em": string,"pct_cobertura": number,"vendas_24m": number,"vendas_calibrada": number,"vendas_confirmada": number,"vendas_estimada": number,"vendas_indicativa": number,"vendas_sem_dado": number
            }[]
                           },
"m2_confirmar_area_planta":
{ Args: { "area_privativa": number,"observacao": string,"planta_id": string,"vagas_inclusas": number }; Returns: {
              "area_iptu_referencia": number,
"area_privativa": number | null,
"atualizado_em": string,
"criado_em": string,
"especial": boolean,
"faixa_erro_pct": number | null,
"fator": number | null,
"fonte_area": Database["public"]['Enums']["m2_fonte_dado"] | null,
"id": string,
"motivo_revisao": Database["public"]['Enums']["m2_motivo_revisao"] | null,
"predio_id": string,
"qtd_unidades": number,
"quartos": number | null,
"revisao_pendente": boolean,
"selo": Database["public"]['Enums']["m2_selo_area"],
"vagas_inclusas": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "m2_plantas"
        isOneToOne: true
        isSetofReturn: false
      } },
"m2_cota_calculo":
{ Args: { "p_cliente_id": string,"p_limite_basico": number,"p_limite_pro": number }; Returns: {
              "limite": number,"usados": number
            }[]
                           },
"m2_cota_relatorio":
{ Args: { "p_cliente_id": string,"p_limite_basico": number,"p_limite_pro": number }; Returns: {
              "limite": number,"usados": number
            }[]
                           },
"m2_cria_assinatura":
{ Args: { "p_cliente_id": string,"p_valor": number }; Returns: string
                           },
"m2_cria_codigo_oauth":
{ Args: { "p_cliente_id": string,"p_code_challenge": string,"p_codigo_hash": string,"p_oauth_cliente_id": string,"p_redirect_uri": string,"p_validade_s": number }; Returns: undefined
                           },
"m2_cria_relatorio":
{ Args: { "p_cliente_id": string,"p_codigo": string,"p_corretor": Json,"p_dados": Json,"p_limite_basico": number,"p_limite_pro": number,"p_planta_id": string,"p_preco_pedido": number,"p_predio_id": string,"p_preparado_para": string,"p_publico": Database["public"]['Enums']["m2_publico_relatorio"],"p_unidade": string }; Returns: {
              "limite": number,"permitido": boolean,"usados": number
            }[]
                           },
"m2_define_categoria_cliente":
{ Args: { "p_categoria": Database["public"]['Enums']["m2_categoria_cliente"],"p_cliente_id": string }; Returns: undefined
                           },
"m2_eh_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"m2_enfileira_calibracao":
{ Args: { "p_max_conta_dia": number,"p_predio": string,"p_recoleta_dias": number,"p_token": string }; Returns: string
                           },
"m2_entorno_predio":
{ Args: { "p_predio_id": string,"p_raio_m": number }; Returns: {
              "apartamentos": number,"area": string,"domicilios": number,"domicilios_ocupados": number,"moradores": number,"moradores_60_mais": number,"moradores_ate_14": number,"moradores_com_domicilio": number,"moradores_com_idade": number,"ocupados_com_tipo": number,"setores": number
            }[]
                           },
"m2_entra_cliente":
{ Args: { "p_email": string,"p_limite_novos_dia": number,"p_sub": string }; Returns: {
              "cliente_id": string,"situacao": string
            }[]
                           },
"m2_fila_revisao":
{ Args: { "bairro": number,"deslocamento": number,"janela_meses": number,"limite": number,"motivo": Database["public"]['Enums']["m2_motivo_revisao"] }; Returns: {
              "area_iptu": number,"area_privativa": number,"areas_anuncios": (number)[],"areas_editais": (number)[],"bairro_nome": string,"data_venda": string,"fator": number,"fator_predio": number,"item_id": string,"logradouro": string,"m2_privativo": number,"motivo": Database["public"]['Enums']["m2_motivo_revisao"],"numero": number,"predio_id": string,"selo": Database["public"]['Enums']["m2_selo_area"],"tipo": string,"total_motivo": number,"unidade": string,"valor_total": number,"vendas_janela": number
            }[]
                           },
"m2_itbi_reatribuir_bairros":
{ Args: { "p_bairros": (number)[],"p_hashes": (string)[],"p_origens": (Database["public"]['Enums']["m2_origem_bairro"])[] }; Returns: number
                           },
"m2_itbi_substituir_ano":
{ Args: { "ano": number,"execucao_id": string,"hashes": (string)[] }; Returns: number
                           },
"m2_ligar_predios_censo":
{ Args: { "linhas": Json }; Returns: number
                           },
"m2_ligar_transacoes_unidades":
{ Args: { "p_desde"?: string }; Returns: number
                           },
"m2_listar_predios":
{ Args: { "bairro": number,"busca": string,"deslocamento": number,"janela_meses": number,"limite": number,"selo": Database["public"]['Enums']["m2_selo_area"],"so_revisao": boolean }; Returns: {
              "ano_construcao": number,"bairro_id": number,"bairro_nome": string,"id": string,"logradouro": string,"numero": number,"pior_selo": Database["public"]['Enums']["m2_selo_area"],"qtd_plantas": number,"revisao_pendente": boolean,"total": number,"total_unidades": number,"vendas_janela": number
            }[]
                           },
"m2_marcar_outlier":
{ Args: { "fora_da_curva": boolean,"venda_id": string }; Returns: {
              "area_privativa": number | null,
"atualizado_em": string,
"criado_em": string,
"data_transacao": string,
"fora_da_curva": boolean,
"id": string,
"m2_iptu": number,
"m2_privativo": number | null,
"marcado_manual": boolean,
"planta_id": string | null,
"predio_id": string,
"qtd_vagas_separadas": number,
"selo_area": Database["public"]['Enums']["m2_selo_area"],
"transacao_apartamento_id": string,
"transacoes_vagas_ids": (string)[],
"unidade_id": string,
"vagas_inclusas_area": number | null,
"valor_apartamento": number,
"valor_total": number,
"valor_vagas": number
            }
                          SetofOptions: {
        from: "*"
        to: "m2_vendas_consolidadas"
        isOneToOne: true
        isSetofReturn: false
      } },
"m2_marcar_planta_especial":
{ Args: { "especial": boolean,"planta_id": string }; Returns: {
              "area_iptu_referencia": number,
"area_privativa": number | null,
"atualizado_em": string,
"criado_em": string,
"especial": boolean,
"faixa_erro_pct": number | null,
"fator": number | null,
"fonte_area": Database["public"]['Enums']["m2_fonte_dado"] | null,
"id": string,
"motivo_revisao": Database["public"]['Enums']["m2_motivo_revisao"] | null,
"predio_id": string,
"qtd_unidades": number,
"quartos": number | null,
"revisao_pendente": boolean,
"selo": Database["public"]['Enums']["m2_selo_area"],
"vagas_inclusas": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "m2_plantas"
        isOneToOne: true
        isSetofReturn: false
      } },
"m2_mediana_bairro":
{ Args: { "bairro_slug": string,"janela_meses": number,"quartos": number }; Returns: {
              "bairro": string,"com_vagas_inclusas": number,"distribuicao_selos": Json,"mediana_m2_privativo": number,"n_vendas": number,"p25": number,"p75": number
            }[]
                           },
"m2_normalizar_endereco":
{ Args: { "texto": string }; Returns: string
                           },
"m2_ocorrencias_predio":
{ Args: { "p_predio_id": string }; Returns: Json
                           },
"m2_registra_calculo":
{ Args: { "p_cliente_id": string,"p_limite_basico": number,"p_limite_pro": number }; Returns: {
              "limite": number,"permitido": boolean,"usados": number
            }[]
                           },
"m2_registra_checkout":
{ Args: { "p_assinatura_id": string,"p_checkout_id": string }; Returns: undefined
                           },
"m2_registra_cliente_oauth":
{ Args: { "p_dias_sem_uso": number,"p_limite_hora": number,"p_nome": string,"p_redirect_uris": (string)[] }; Returns: string
                           },
"m2_registra_teste_site":
{ Args: { "p_ip_hash": string,"p_janela_dias": number,"p_predio_id": string }; Returns: boolean
                           },
"m2_relatorio_por_codigo":
{ Args: { "p_codigo": string }; Returns: {
              "codigo": string,"corretor": Json,"criado_em": string,"dados": Json,"preco_pedido": number,"preparado_para": string,"publico": Database["public"]['Enums']["m2_publico_relatorio"],"unidade": string,"versao": number
            }[]
                           },
"m2_relatorios_do_cliente":
{ Args: { "p_cliente_id": string,"p_limite": number }; Returns: {
              "codigo": string,"criado_em": string,"endereco": string,"preparado_para": string,"publico": Database["public"]['Enums']["m2_publico_relatorio"]
            }[]
                           },
"m2_salva_corretor":
{ Args: { "p_cliente_id": string,"p_creci": string,"p_creci_uf": string,"p_nome": string,"p_quer_premium": boolean,"p_telefone": string }; Returns: undefined
                           },
"m2_substituir_fatores_referencia":
{ Args: { "linhas": Json }; Returns: number
                           },
"m2_troca_codigo_oauth":
{ Args: { "p_challenge_do_verifier": string,"p_codigo_hash": string,"p_oauth_cliente_id": string,"p_redirect_uri": string,"p_token_hash": string,"p_token_prefixo": string }; Returns: string
                           },
"m2_ultimas_execucoes":
{ Args: Record<PropertyKey, never>; Returns: {
              "concluida_em": string,"iniciada_em": string,"linhas_gravadas": number,"linhas_lidas": number,"mensagem_erro": string,"rotina": string,"status": Database["public"]['Enums']["m2_status_execucao"]
            }[]
                           },
"m2_unidades_por_sql":
{ Args: { "sqls": (string)[] }; Returns: {
              "bairro_id": number,"predio_id": string,"sql": string,"unidade_id": string
            }[]
                           },
"m2_usa_token_mcp":
{ Args: { "p_hash": string,"p_por_dia_basico": number,"p_por_dia_pro": number,"p_por_minuto_basico": number,"p_por_minuto_pro": number }; Returns: {
              "espera_s": number,"permitido": boolean,"token_id": string
            }[]
                           },
"m2_vendas_remover_obsoletas":
{ Args: { "manter": (string)[] }; Returns: number
                           },
"m2_vizinhanca_predio":
{ Args: { "p_comercios_listados"?: number,"p_escolas_listadas": number,"p_predio_id": string,"p_raio_comercio_m": number,"p_raio_escolas_m": number }; Returns: Json
                           }
          }
          Enums: {
            "m2_categoria_cliente": "basico"|"pro"|"admin","m2_censo_metodo": "endereco"|"numero_vizinho"|"logradouro"|"cep","m2_finalidade_anuncio": "venda"|"aluguel","m2_fonte_dado": "itbi"|"iptu"|"anuncio"|"pagina_condominio"|"edital_leilao"|"revisao_manual"|"fator_referencia"|"calibracao","m2_fonte_vizinhanca": "escolas"|"comercios"|"ocorrencias"|"tombamento","m2_grupo_comercio": "mercado"|"padaria"|"farmacia"|"restaurante_bar"|"academia"|"papelaria"|"banca_jornal"|"acougue"|"pet_shop"|"veterinario"|"lavanderia"|"salao_beleza"|"chaveiro"|"hospital"|"clinica"|"laboratorio"|"posto_combustivel"|"banco","m2_motivo_revisao": "fator_incoerente"|"anuncios_divergentes"|"anuncio_ambiguo"|"planta_especial"|"venda_fora_da_curva"|"edital_divergente","m2_origem_bairro": "campo"|"cep"|"quadra"|"iptu","m2_papel_usuario": "admin","m2_publico_relatorio": "comprador"|"proprietario","m2_rede_escola": "federal"|"estadual"|"municipal"|"particular","m2_selo_area": "confirmada"|"calibrada"|"indicativa"|"estimada"|"sem_dado","m2_situacao_assinatura": "aguardando"|"ativa"|"atrasada"|"cancelada","m2_status_casamento": "casado_planta"|"casado_predio"|"ambiguo"|"sem_predio"|"descartado","m2_status_casamento_edital": "casado_unidade"|"casado_predio"|"sem_predio"|"descartado","m2_status_execucao": "em_andamento"|"concluida"|"falhou"|"substituida","m2_tipo_unidade": "apartamento"|"vaga"|"outro"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "m2_categoria_cliente": ["basico", "pro", "admin"],"m2_censo_metodo": ["endereco", "numero_vizinho", "logradouro", "cep"],"m2_finalidade_anuncio": ["venda", "aluguel"],"m2_fonte_dado": ["itbi", "iptu", "anuncio", "pagina_condominio", "edital_leilao", "revisao_manual", "fator_referencia", "calibracao"],"m2_fonte_vizinhanca": ["escolas", "comercios", "ocorrencias", "tombamento"],"m2_grupo_comercio": ["mercado", "padaria", "farmacia", "restaurante_bar", "academia", "papelaria", "banca_jornal", "acougue", "pet_shop", "veterinario", "lavanderia", "salao_beleza", "chaveiro", "hospital", "clinica", "laboratorio", "posto_combustivel", "banco"],"m2_motivo_revisao": ["fator_incoerente", "anuncios_divergentes", "anuncio_ambiguo", "planta_especial", "venda_fora_da_curva", "edital_divergente"],"m2_origem_bairro": ["campo", "cep", "quadra", "iptu"],"m2_papel_usuario": ["admin"],"m2_publico_relatorio": ["comprador", "proprietario"],"m2_rede_escola": ["federal", "estadual", "municipal", "particular"],"m2_selo_area": ["confirmada", "calibrada", "indicativa", "estimada", "sem_dado"],"m2_situacao_assinatura": ["aguardando", "ativa", "atrasada", "cancelada"],"m2_status_casamento": ["casado_planta", "casado_predio", "ambiguo", "sem_predio", "descartado"],"m2_status_casamento_edital": ["casado_unidade", "casado_predio", "sem_predio", "descartado"],"m2_status_execucao": ["em_andamento", "concluida", "falhou", "substituida"],"m2_tipo_unidade": ["apartamento", "vaga", "outro"]
          }
        }
} as const
