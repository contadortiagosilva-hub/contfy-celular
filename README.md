# Contfy Financeiro (celular)

Aplicativo do celular do Contfy: mostra as contas a receber do escritório a partir de um arquivo
**criptografado** (AES-256-GCM, chave por PBKDF2-SHA256) que o Contfy grava no OneDrive do próprio usuário, e
envia as baixas de volta para a mesma pasta.

- Este repositório contém **só o código** do aplicativo. Nenhum dado fica aqui nem passa por este site.
- O login é feito no site da Microsoft. O aplicativo só conversa com `login.microsoftonline.com`,
  `graph.microsoft.com` e o servidor de arquivos da Microsoft.
- Não usa nenhuma biblioteca de fora: só a Web Crypto do navegador.
