/**
 * Relatório de exemplo do site (épico 8.26, teaser "Premium para corretores em breve"). Os números são reais: saíram
 * do MCP do Fechou por Quanto em 19/12/2026 (avaliar_apartamento e vendas_predio da Alameda Jauaperi, 185, em Moema),
 * no formato que fotoDosDados grava. Só o corretor é um marcador ("Seu nome"), porque o exemplo não é de ninguém.
 */
import type { LinhaRelatorio } from "./modelo";

const venda = (data: string, unidade: string, valor_total: number, area_privativa: number, selo_area: string, m2_privativo: number, mesma_planta: boolean) =>
  ({ data, unidade, valor_total, area_privativa, selo_area, m2_privativo, mesma_planta });

export const RELATORIO_EXEMPLO: LinhaRelatorio = {
  codigo: "exemplo",
  publico: "comprador",
  unidade: null,
  preco_pedido: null,
  preparado_para: null,
  corretor: { nome: "Seu nome", creci: "000000", creci_uf: "SP", telefone: "11900000000" },
  criado_em: "2026-12-19T15:00:00Z",
  dados: {
    gerado_em: "2026-12-19T15:00:00Z",
    imovel: { endereco: "Alameda Jauaperi, 185", bairro: "Moema", nome: "Ibirapuera Park Houses", ano_construcao: 2024, pavimentos: 29, unidades: 110 },
    avaliacao: {
      planta: { area_privativa: 153, selo: "Calibrada", quartos: 3, origem: "planta_mais_comum" },
      avaliacao: {
        nivel: "mesma_planta", preco_provavel: 3602000, faixa_min: 3434000, faixa_max: 3723000, area_privativa: 153, selo_area: "Calibrada",
        m2_privativo: 23543, n_vendas: 8, confianca: "alta",
        motivo_confianca: "8 vendas da mesma planta, com variação de 8% entre o 1º e o 3º quartil; selo da área privativa: Calibrada.",
        margem_negociacao_pct: null, preco_anuncio_sugerido: null,
      },
      ipca_referencia: "2026-10",
      historia: { texto: "O Ibirapuera Park Houses fica na Alameda Jauaperi, 185, em Moema. Tem 29 andares e 110 apartamentos e foi construído em 2024, há 2 anos. Desde 2025, a Prefeitura registrou 28 vendas de apartamentos dele; a mais recente foi em setembro de 2026. A maior delas foi de R$ 3,85 milhões, em agosto de 2026. O metro quadrado privativo subiu de R$ 11.762 em 2025 para R$ 21.510 nos últimos 12 meses, 82,9% a mais (77,8% acima da inflação)." },
      liquidez: { vendas_12m_predio: 12, giro_anual_pct: 10.9, vendas_mes_bairro: 105.6, posicao_bairro: "5º de 16 bairros" },
      entorno: {
        texto: "No entorno do prédio, num raio de 500 m, o Censo 2022 contou 6.463 moradores em 3.688 domicílios. 95% dos domicílios ocupados são apartamentos (na cidade, 36%). 28% dos moradores têm 60 anos ou mais (na cidade, 18%) e 14% têm até 14 anos (na cidade, 17%).",
        fonte: "Censo 2022 (IBGE), setores censitários a até 500 m do prédio",
      },
      vizinhanca: {
        texto: "A até 1 km há 23 escolas de educação básica (3 públicas e 20 particulares); a mais próxima é Nossa Senhora Aparecida Colegio Franciscano (particular, educação infantil, ensino fundamental e ensino médio), a 270 m. A até 300 m, a Receita Federal registra empresas ativas de 3 mercados, 4 padarias, 6 farmácias, 20 restaurantes e bares e 3 academias. Os mais próximos com nome: mercado Oxxo Center Med, a 190 m; padaria Patisserie Mara MELLO., a 220 m; farmácia Florallys Farmacia, a 70 m; restaurante ou bar Zur Culinaria e Zar Restaurante, a 20 m; academia Action 360, a 100 m.",
        escolas: { fonte: "Censo Escolar 2024 (INEP), escolas de educação básica em atividade, localizadas pelo CNEFE 2022 (IBGE)" },
        comercio: { fonte: "CNPJ da Receita Federal, dez/2026, empresas ativas pelo CNAE principal, localizadas pelo CNEFE 2022 (IBGE)" },
      },
      ocorrencias: {
        texto: "A até 500 m do prédio, a SSP-SP tem 97 boletins de roubo e 347 boletins de furto, além de 1 de roubo e 7 de furto de veículo (de nov/2025 a out/2026). Para comparar, a mediana dos 730 prédios de Moema na base é de 118 roubos e 352 furtos no mesmo raio. Na planilha de celulares, são 54 roubos e 133 furtos de celular no mesmo raio; o mesmo boletim pode estar nos números acima. São ocorrências registradas em boletim, não todas as que aconteceram.",
        fonte: "SSP-SP, boletins de ocorrência registrados de nov/2025 a out/2026, pela posição informada no boletim",
      },
    },
    vendas_predio: {
      meses: 36, total: 20,
      lista: [
        venda("2026-09-24", "AP 221", 3696000, 153, "Calibrada", 24156.86, true),
        venda("2026-08-28", "AP 222", 3628400, 153, "Calibrada", 23715.03, true),
        venda("2026-08-28", "AP 212", 3854000, 153, "Calibrada", 25189.54, true),
        venda("2026-04-30", "AP 132", 3463562.22, 153, "Calibrada", 22637.66, true),
        venda("2026-03-16", "AP 141", 2953608.9, 153, "Calibrada", 19304.63, true),
        venda("2026-01-28", "AP 122", 3653028, 153, "Calibrada", 23876, true),
        venda("2025-12-23", "AP 22", 3068816.1, 153, "Calibrada", 20057.62, true),
        venda("2025-11-10", "AP 72", 3390250, 153, "Calibrada", 22158.5, true),
        venda("2026-06-29", "STUDO RES 1304", 500000, 24.53, "Estimada", 20383.2, false),
        venda("2026-01-07", "STUDO RES 1008", 420000, 24.53, "Estimada", 17121.89, false),
      ],
    },
    aviso: "Estimativa de mercado feita com vendas reais registradas no ITBI, corrigidas pelo IPCA. Não é laudo nem PTAM (NBR 14653).",
  },
};
