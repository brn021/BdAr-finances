# Backend da versão 2 (Google Apps Script)

O `Code.gs` é um projeto Apps Script **novo e separado**. Lê e escreve só as tabs novas da folha **BDAR FIN** (`Config`, `Despesas`, `Pockets`, `Dividas`, `Movimentos`, `Compra`). As tabs antigas (`Joint`, `Bruno`, `Laura`, `Contributions`, `Settlements`, `Log`, …) e a app antiga continuam a funcionar sem mudanças.

## Instalar (uma vez, uns 5 minutos)

1. Abre [script.google.com](https://script.google.com) → **Novo projeto**. Dá-lhe o nome `PULSE Finanças v2`.
2. Apaga o que está no `Code.gs` do editor e cola o conteúdo de [`backend/Code.gs`](Code.gs).
3. ⚙ **Definições do projeto**:
   - **Fuso horário**: `(GMT+00:00) Dublin`.
   - **Propriedades do script** → **Adicionar propriedade**: nome `PASSWORD`, valor = a password partilhada da app.
4. No editor, escolhe a função **`setup`** e carrega em **Executar**. Autoriza o acesso à folha. No registo aparece `Tabs criadas: Config, Despesas, Pockets, Dividas, Movimentos, Compra`. Se voltares a correr, não apaga nem substitui nada.
5. **Implementar → Nova implementação** → tipo **Aplicação Web**:
   - Executar como: **Eu**
   - Quem tem acesso: **Qualquer pessoa**
   
   Carrega em **Implementar** e copia o URL que acaba em `/exec`.
6. Abre [brn021.github.io/BdAr-finances/v2/](https://brn021.github.io/BdAr-finances/v2/), cola o link e a password. (Ou envia o link e fica fixo na app, para a Laura só pôr a password.)

## Mudar valores

Muda-se diretamente na folha, sem mexer em código:

| O quê | Onde |
|---|---|
| Valor, dia ou conta de uma despesa | tab `Despesas` (coluna `ativo` liga e desliga) |
| Quanto cada um põe por mês nos pockets novos (Renovations, Imprevistos, Brazil credit) | tab `Pockets`, colunas `mensal_bruno` e `mensal_laura` |
| Total a devolver à Luiza e à Ana Lúcia | tab `Dividas`, coluna `total` |
| Rendimentos, split, parcelas, dados do crédito | tab `Config` |

A app recalcula tudo a partir daí: a parte de cada um, as transferências do mês e as referências.

## Atualizar o código mais tarde

Cola a nova versão do `Code.gs` → **Guardar** → **Implementar → Gerir implementações** → lápis → **Versão: Nova versão** → **Implementar**. O link `/exec` não muda. Não é preciso voltar a correr `setup`.

## Testes

`npm test` corre o `Code.gs` contra uma folha imitada em memória (`tests/backend.test.cjs`) e confirma as contas da app (`tests/core.test.cjs`). Se mudares os valores iniciais em `v2/core.js`, corre `node tools/sync-backend-seed.cjs` para os copiar para o `Code.gs`.
