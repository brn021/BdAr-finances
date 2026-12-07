# PULSE · Finanças

App de finanças do Bruno e da Laura. Os dados vivem na folha Google **BDAR FIN**; a app só lê e escreve lá através de um Apps Script.

| Pasta | O quê |
|---|---|
| `index.html` | Versão 1 (a que está em uso até à troca). |
| `v2/` | Versão 2, depois da compra da casa: [brn021.github.io/BdAr-finances/v2/](https://brn021.github.io/BdAr-finances/v2/). Com `?demo` abre com dados de exemplo. |
| `backend/` | Apps Script da versão 2 e instruções de instalação. |
| `tests/` | `npm test`: contas e backend, sem rede. |

## Versão 2 em resumo

- **Início**: Guia do mês, contadores do Brazil credit (Luiza e Ana Lúcia), crédito da casa, fundos Renovations e Imprevistos.
- **Conjunta**: despesas por pocket, de onde sai o dinheiro (Revolut conjunta, PTSB conjunta, conta da Laura) e o split.
- **Guia**: transferências por mês. Cada uma tem uma referência fixa, por exemplo `CC DEZ26 L1/2` (destino, mês que paga, quem, parcela). O mês vem da referência, não do dia em que a transferência foi feita. O histórico mostra as duas coisas.
- **Pessoal**: rendimento, parte da conjunta, despesas pessoais e o que sobra. As contas à parte entre os dois ficam no fim, discretas.
- **Compra da casa** (menu ⋯): registo de quem pôs quanto, só para consulta.
