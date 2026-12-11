# Integração da visão local por token

`vision.ts` gera luzes `PRIMARY` em `OBR.scene.local`, uma por item `CHARACTER` configurado e criado pelo jogador atual (`createdUserId === OBR.player.getId()`). Elas são visíveis somente naquela instância e acompanham o token. A função não altera ownership, fog fill, metadados compartilhados ou permissões. Uma luz só afeta a névoa dinâmica; não produz visão útil se a configuração de fog da sala não a usar.

Para integrar manualmente em `main.ts` (intencionalmente não alterado neste patch):

1. Importe `syncPlayerTokenVision` de `./vision.js`.
2. Depois que a cena e `data.tokenVision` estiverem carregadas, chame `await syncPlayerTokenVision(data.tokenVision)`.
3. Chame novamente após mudanças em `data.tokenVision`, `OBR.scene.items.onChange` (movimento/alteração de tokens) e `OBR.player.onChange`; faça a sincronização somente com a cena pronta. Exemplo de callback de itens: `OBR.scene.items.onChange(() => { void syncPlayerTokenVision(data.tokenVision); })`.
4. Não inclua essas luzes em `data.lights`, nem replique os efeitos em `OBR.scene.items`; isso os transformaria em luzes compartilhadas. Não chame `OBR.scene.fog.setFilled` para cada jogador: isso altera o estado da cena, não cria uma fronteira de privacidade.
5. Mantenha o controle de alcance em um fluxo explicitamente autorizado pelo mestre. `room` metadata é compartilhada, portanto `tokenVision` e IDs/ranges não são segredos.

## Limites deliberados

- `OBR.scene.local` é documentado como temporário e visível apenas ao usuário atual. Isso permite uma sobreposição visual individual, mas não restringe acesso a mapa, itens, metadados ou dados de cena. Não é isolamento contra inspeção da API, extensões, screenshots ou jogadores que já tenham acesso à cena.
- O filtro usa `createdUserId` como ownership identificável no SDK. Tokens criados pelo mestre não recebem a luz de um jogador; não tentamos alterar/criar ownership automaticamente. Use somente um mecanismo de transferência de ownership suportado pelo Owlbear ou tokens criados pelo próprio jogador.
- Todos os tokens elegíveis de uma mesma conta contribuem para a mesma vista da sessão; o sistema não cria uma janela/vista separada por token.
- Qualquer outra luz `PRIMARY` que a extensão ou outra extensão gere nessa instância também pode revelar área. O mapa deve continuar protegido por fog e permissões nativas do Owlbear; o módulo não consegue impor segredo individual.
- Validar em sala real é necessário: este patch testa somente a política e o plano puro, não o renderizador Dynamic Fog, as permissões configuradas na sala, nem a compatibilidade com extensões de fog de terceiros.
