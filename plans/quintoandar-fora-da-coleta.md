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
