# webBudget

O webBudget é um sistema livre e de código aberto para controle de finanças pessoais: carteiras, cartões, centros de custo, classificações, períodos financeiros e os movimentos do dia a dia, com usuários e permissões por área. A interface está em português do Brasil e em inglês.

- **Site:** https://webbudget.com.br/
- **Demonstração:** https://demo.webbudget.com.br, com o login já preenchido e dados de exemplo que voltam ao estado inicial a cada 48h
- **Versão 3:** continua no repositório [arthurgregorio/web-budget](https://github.com/arthurgregorio/web-budget)

## Instalação (imagens Docker)

Cada versão é uma release do GitHub que publica as imagens `ghcr.io/web-budget/server` e `ghcr.io/web-budget/client`, e a tag `latest` aponta para a última versão lançada. Versões futuras podem ter pré-lançamentos (`vX.Y.Z-rcN`), publicados como prerelease, que não movem a `latest` ([Lançamentos](https://github.com/web-budget/monorepo/wiki/Lancamentos)). A instalação fica no repositório [`web-budget/docker`](https://github.com/web-budget/docker), com o compose que sobe o Postgres, o server e o client:

```bash
git clone https://github.com/web-budget/docker.git webbudget
cd webbudget
cp example.env .env
# no .env, informe a versão (WEBBUDGET_VERSION=v4.0.0) e a MAIL_ENCRYPTION_KEY (openssl rand -base64 32)
docker compose up -d
```

Abra **http://localhost:8080**. Na primeira subida, o usuário `admin@webbudget.com.br` é criado com a senha de `ADMIN_DEFAULT_PASSWORD` ou com uma aleatória, que aparece no log (`docker compose logs server`). O servidor de e-mail se configura depois, na tela Configurações → E-mail. A página [Instalação com Docker](https://github.com/web-budget/monorepo/wiki/Instalacao-com-Docker) traz os detalhes (e-mail, fuso, backup e atualização). Para rodar a `main` ainda não lançada, o `web-budget/docker` tem a pasta `build-from-source/`: veja [Compilar a partir do código-fonte](https://github.com/web-budget/monorepo/wiki/Compilar-do-codigo-fonte).

## Início rápido (desenvolvimento)

Este repositório é um monorepo: `server/` (Kotlin, Spring Boot 4, jOOQ, PostgreSQL 18) e `client/` (Vue 3, TypeScript). É preciso ter JDK 25, Docker, Node 24 e pnpm.

Em um terminal, a partir de `server/`, suba a API na porta 8085 (o PostgreSQL e o MailDev sobem junto):

```bash
./gradlew bootRun
```

Em outro, a partir de `client/`, suba a interface na porta 8086:

```bash
pnpm install
pnpm dev
```

Abra **http://localhost:8086**. Na primeira subida do server, o usuário `admin@webbudget.com.br` é criado com uma senha aleatória, que aparece no log. A página [Desenvolvimento local](https://github.com/web-budget/monorepo/wiki/Desenvolvimento-local) traz os detalhes.

Uma instância nova começa sem centros de custo nem classificações. A pasta [`sample-data/`](sample-data) tem um cadastro inicial pronto, que se carrega uma vez com `./sample-data/load-sample-data.ps1` (ou `.sh`): veja a página [Sample data](https://github.com/web-budget/monorepo/wiki/Sample-data).

## Documentação

Toda a documentação fica na [wiki](https://github.com/web-budget/monorepo/wiki):

- **Começando:** [Visão geral e funcionalidades](https://github.com/web-budget/monorepo/wiki/Visao-geral-e-funcionalidades)
- **Tecnologia e desenho:** [Arquitetura](https://github.com/web-budget/monorepo/wiki/Arquitetura), [Stack do server](https://github.com/web-budget/monorepo/wiki/Stack-do-server), [Stack do client](https://github.com/web-budget/monorepo/wiki/Stack-do-client), [Modelo de segurança](https://github.com/web-budget/monorepo/wiki/Modelo-de-seguranca)
- **Compilar e rodar:** [Instalação com Docker](https://github.com/web-budget/monorepo/wiki/Instalacao-com-Docker), [Compilar a partir do código-fonte](https://github.com/web-budget/monorepo/wiki/Compilar-do-codigo-fonte), [Desenvolvimento local](https://github.com/web-budget/monorepo/wiki/Desenvolvimento-local), [Pipeline de CI](https://github.com/web-budget/monorepo/wiki/Pipeline-de-CI)
- **Configuração:** [Variáveis de ambiente](https://github.com/web-budget/monorepo/wiki/Variaveis-de-ambiente), [Perfis do Spring](https://github.com/web-budget/monorepo/wiki/Perfis-do-Spring), [Login com Google](https://github.com/web-budget/monorepo/wiki/Login-com-Google), [E-mail](https://github.com/web-budget/monorepo/wiki/E-mail)
- **Projeto:** [Lançamentos](https://github.com/web-budget/monorepo/wiki/Lancamentos), [Contribuindo](https://github.com/web-budget/monorepo/wiki/Contribuindo)

## Acompanhe o desenvolvimento

- [Issues](https://github.com/web-budget/monorepo/issues): todo trabalho começa como uma
- [Milestones](https://github.com/web-budget/monorepo/milestones): o que entra em cada versão
- [Project do webBudget](https://github.com/orgs/web-budget/projects/7): o andamento por tarefa

## Contato

Quer contribuir ou tirar uma dúvida? Escreva para contato@consusoft.com.br.

## Licença

Distribuído sob a [Licença Apache 2.0](LICENSE).
