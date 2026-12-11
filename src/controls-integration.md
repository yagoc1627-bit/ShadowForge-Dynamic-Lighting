# Integração dos controles contextuais

`controls.ts` registra uma entrada **Portas ShadowForge** no menu contextual de tokens. Para evitar qualquer ícone na barra, usa somente `OBR.contextMenu` e `OBR.popover` — não registra `OBR.action` nem altera os modos de desenho.

## Como ligar ao inicializador

No `main.ts`, importe a função:

```ts
import { registerShadowForgeControls } from "./controls";
```

Chame-a uma vez dentro do callback já existente de `OBR.onReady`, por exemplo no começo do `try`:

```ts
await registerShadowForgeControls();
```

O URL padrão é o documento atual da extensão, sem query/hash. Para uma hospedagem com URL não padrão, passe o URL público completo: `await registerShadowForgeControls("https://exemplo.com/caminho/index.html")`. O ícone do item contextual usa `door.svg` relativo a esse documento.

## Comportamento e limites

- A entrada aparece para mestres quando a seleção é de personagem/token (`layer: CHARACTER`); o callback valida novamente o item acionado antes de abrir o popover.
- O popover ancora no token e carrega a UI existente da extensão, onde a aba **Portas** permite ver/abrir/fechar portas e, como mestre, removê-las. A criação e configuração geométrica continuam na UI existente.
- Nenhum ícone de action/barra é criado. O ícone `door.svg` só é apresentado no menu contextual.
- A interface do popover é a aplicação completa atual; não adiciona rota/tela nova nem reescreve o estado das portas. A integração requer a chamada acima; este commit não altera `main.ts`, o manifest ou os estilos.
- Para remover a entrada durante teardown, use `unregisterShadowForgeControls()` exportada pelo módulo.
