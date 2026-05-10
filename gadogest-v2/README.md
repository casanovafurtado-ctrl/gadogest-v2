# 🐄 GadoGest v2 – Com Login e Mais Gráficos

Sistema de gestão de gado de corte com autenticação por e-mail/senha e dashboard visual completo.

## Novidades da v2
- ✅ Login e cadastro por e-mail e senha (Firebase Auth)
- ✅ Primeiro cadastro vira Administrador automaticamente
- ✅ Painel de usuários (admin pode ver e remover membros)
- ✅ Sidebar recolhível com navegação intuitiva
- ✅ 7 gráficos no dashboard: raças, idades, estágio de engorda, custos mensais, cobertura vacinal, top 5 venda e custos por categoria
- ✅ Gráficos de área (AreaChart) nas pesagens e histórico
- ✅ Sincronização em tempo real entre todos os usuários

## Passos para publicar

### PASSO 1 — Firebase (mesmo do v1, mas ativando Authentication)
1. Acesse console.firebase.google.com → seu projeto
2. No menu lateral, clique em **Authentication** → **Primeiros passos**
3. Na aba **Método de login**, clique em **E-mail/senha** → Ative → Salvar
4. O Firestore já deve estar ativo (se não, siga o README do v1 para criá-lo)
5. Atualize as Regras do Firestore para:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /gadogest/{document} {
      allow read, write: if request.auth != null;
    }
    match /gadogest_usuarios/{document} {
      allow read, write: if request.auth != null;
    }
  }
}
```

### PASSO 2 — GitHub
Mesmo processo do v1: crie ou atualize o repositório com estes arquivos.

### PASSO 3 — Vercel
Mesmo processo do v1. Se já tem o v1 no Vercel, crie um novo projeto ou atualize o repositório com os arquivos do v2.

As variáveis de ambiente são as mesmas do v1 (VITE_FIREBASE_*).

## Como usar
1. Acesse o link do Vercel
2. Clique em **"Criar conta"** e preencha nome, e-mail e senha
3. O primeiro usuário a se cadastrar vira **Administrador**
4. Compartilhe o link com a família — cada um cria sua própria conta
5. Todos veem e editam os mesmos dados em tempo real

## Estrutura dos arquivos
```
src/
  App.jsx        ← Verifica autenticação e redireciona
  Login.jsx      ← Tela de login / cadastro
  Dashboard.jsx  ← Sistema completo com todos os módulos
  firebase.js    ← Configuração Firebase (Auth + Firestore)
  main.jsx       ← Ponto de entrada React
```
