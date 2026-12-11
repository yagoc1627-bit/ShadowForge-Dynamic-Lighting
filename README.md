# ShadowForge — Dynamic Lighting for Owlbear Rodeo

Projeto inicial de extensão para Owlbear Rodeo 2, com interface em português.

## Estado atual

Este repositório contém um protótipo técnico, não uma versão final validada.

- Painel com abas para luzes, portas, paredes e visão.
- Integração inicial com itens Light e Wall do SDK/Dynamic Fog.
- Metadados de sala para configurações compartilhadas.
- Controles iniciais de portas e barreiras.

## Limitações conhecidas

- Cor e animação de luzes ainda não estão implementadas no renderizador.
- A visão por token ainda é armazenada como configuração e precisa de integração completa.
- Desenho visual de paredes e portas por clique/arraste ainda não foi implementado.
- Multiplayer e permissões precisam de testes em salas reais.

## Desenvolvimento

Requer Node.js 20+.

```bash
npm install
npm run dev
npm run build
```

O build deve ser publicado em HTTPS e o manifesto `manifest.json` precisa apontar para a aplicação hospedada.

Consulte o código e valide as APIs com a documentação oficial do Owlbear Rodeo antes de usar em uma campanha. Contribuições e testes são bem-vindos.
