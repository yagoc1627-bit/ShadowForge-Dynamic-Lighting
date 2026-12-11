# ShadowForge — Dynamic Lighting for Owlbear Rodeo

Projeto inicial de extensão para Owlbear Rodeo 2, com interface em português.

## Estado atual

Este repositório contém um protótipo técnico, não uma versão final validada.

- Painel com abas para luzes, portas, paredes e visão.
- Integração inicial com itens Light e Wall do SDK/Dynamic Fog.
- Metadados de sala para configurações compartilhadas.
- Controles iniciais de portas e barreiras.
- `src/sync.js` oferece merge de três vias e gravação serializada por instância, mas ainda não está conectado ao fluxo de `main.ts`.

## Limitações conhecidas

- Cor e animação de luzes ainda não estão implementadas no renderizador.
- A visão por token ainda é armazenada como configuração e precisa de integração completa.
- Desenho visual de paredes e portas por clique/arraste ainda não foi implementado.
- Multiplayer e permissões precisam de testes em salas reais.
- `src/geometry.js` fornece validação isolada de segmentos e conversão de barreiras/portas para especificações de parede; esse módulo ainda não está conectado ao fluxo da interface.
- Os testes unitários cobrem lógica pura, não a renderização nem o comportamento em salas Owlbear reais.

### Sincronização e confidencialidade

A API Owlbear documenta `room.setMetadata(update)` como merge parcial das chaves de nível superior, não como transação compare-and-swap. ShadowForge atualmente substitui um objeto inteiro `room-data` por gravação; duas instâncias podem, portanto, sobrescrever mudanças concorrentes feitas dentro desse mesmo objeto. O novo `src/sync.js` reduz esse risco rebaseando edições sobre uma leitura recente, mesclando campos/entidades independentes, serializando gravações dentro da instância e verificando a leitura de retorno. Conflitos no mesmo campo são reportados e resolvidos com a proposta local vencendo. Isso não garante durabilidade nem impede uma corrida entre leitura e escrita.

O módulo é independente e não foi integrado em `main.ts`. Na integração, mantenha um snapshot `baseData` do último estado carregado/confirmado; passe `baseData` e o estado proposto para `sync.save`, substitua o estado local pelo resultado e atualize o snapshot. Reavalie autorização imediatamente antes de cada gravação; se jogadores puderem abrir portas comuns, use `isCommonDoorToggleOnly(latest, merged)` na política para permitir somente essa alteração específica, nunca confiar num booleano de interface obsoleto. Trate `verified: false` como falha/concorrência ainda não resolvida e recarregue ou peça nova ação.

Metadados de sala são compartilhados, não privados. O rótulo `secret` não oculta coordenadas nem estado das portas. Verificações de papel feitas pelo JavaScript da extensão são controles de interface/cooperativos, não uma barreira de segurança contra clientes modificados; permissões Owlbear documentadas regulam operações de camadas (FOG/MAP/PROP etc.) e não fornecem ACL por chave de metadata. Não guarde segredos nesse objeto. A documentação também limita metadados da sala a menos de 16 kB.

## Desenvolvimento

Requer Node.js 20+.

```bash
npm install
npm run dev
npm run test
npm run build
```

O build deve ser publicado em HTTPS e o manifesto `manifest.json` precisa apontar para a aplicação hospedada.

Consulte o código e valide as APIs com a documentação oficial do Owlbear Rodeo antes de usar em uma campanha. Contribuições e testes são bem-vindos.
