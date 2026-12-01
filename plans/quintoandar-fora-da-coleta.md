# QuintoAndar fora da coleta de anúncios (01/12/2026)

Aprovado pelo usuário em 01/12/2026 (item 1 da análise de aceleração da calibração).

## Por quê
Nas duas rodadas de 30/11 (Hobby, 800 créditos cada), das 854 páginas lidas:

| Site | Páginas | Casadas a uma planta, com área exata |
|---|---|---|
| loft.com.br | 293 | 55 (19%) |
| lopes.com.br | 155 | 22 (14%) |
| quintoandar.com.br | 406 | 4 (1%) |

As páginas de condomínio do QuintoAndar trazem só a faixa de área ("de 60 a 120 m²"), que hoje não vira selo.

## O que muda
- `ANUNCIO_DOMINIOS` (regras.ts) passa a `lopes.com.br` e `loft.com.br`; a busca (`siteFilter`) deixa de pedir o QuintoAndar e `allowedDomain` recusa as URLs dele.
- Spec, assunção A4, atualizada.
- Os anúncios do QuintoAndar já gravados continuam no banco e na calibração.

## Como medir
Comparar a próxima rodada com as de 30/11: plantas casadas com área exata por crédito, e plantas que mudam de Estimada para Indicativa ou Calibrada. Se Loft e Lopes não absorverem os créditos (poucos resultados por busca), rever `COLETA_RESULTADOS_POR_PREDIO` ou o teto de prédios.

## Attria entra (01/12/2026, PR separado)
Teste com 4 prédios conhecidos (Caiubi 324, João Ramalho 586, Joaquim Antunes 577, Iguatemi 150), buscando fora de Lopes, Loft e QuintoAndar:
- **Attria** (imobiliária): página de condomínio (`/condominio/…`) com endereço e número, e páginas de imóvel (`/imovel/…`) com área útil exata. Apareceu em 2 dos 4. Entra em `ANUNCIO_DOMINIOS`; as listagens dela (`/condominios/`, `/venda/`, `/aluguel/`) saem antes do scrape (`ANUNCIO_PATHS_LISTAGEM`, agora comparado com host + caminho).
- **DreamCasa**: a busca só devolve listagens (rua inteira, paginação), com vários prédios por página; a extração lê uma página como um imóvel só. Fica de fora.
- **Coelho da Fonseca**: não mostra o endereço, só o nome do condomínio. Fica de fora.
- **Chaves na Mão**: a fonte mais rica (endereço com número e área útil em cada anúncio, nos 4 prédios), mas é portal de classificados, a mesma categoria que o spec descartou (seção 0, ZAP/VivaReal/OLX). Decisão do usuário pendente.
