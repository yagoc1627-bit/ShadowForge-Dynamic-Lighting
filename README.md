# ShadowForge — Dynamic Lighting for Owlbear Rodeo

Extensão experimental em português para Owlbear Rodeo 2.

## Instalação

Quando o GitHub Pages concluir a publicação, adicione este manifesto ao seu perfil do Owlbear Rodeo:

`https://yagoc1627-bit.github.io/ShadowForge-Dynamic-Lighting/manifest.json`

## Estado atual

Esta versão é um protótipo técnico. Inclui painel de luzes, portas comuns/secretas, barreiras e configuração inicial de visão. Ainda não é uma implementação completa de iluminação dinâmica.

## Limitações conhecidas

- Cor e tremulação estão na interface, mas não são renderizadas pelo item Light nativo do SDK.
- A visão por token ainda não aplica automaticamente o alcance salvo ao sistema de visão do Owlbear.
- Paredes e portas são cadastradas por coordenadas; desenho direto no mapa ainda não está implementado.
- A regra de bloqueio de movimento não representa colisão física de tokens.
- Multiplayer, permissões e build precisam de validação em salas reais.

## Desenvolvimento

Requer Node.js 20+.

```bash
npm install
npm run dev
npm run build
```

O GitHub Actions publica automaticamente a pasta `dist` no GitHub Pages após cada envio para `main`.

Consulte a documentação oficial do [Owlbear Rodeo SDK](https://docs.owlbear.rodeo/extensions/) antes de ampliar a integração.
