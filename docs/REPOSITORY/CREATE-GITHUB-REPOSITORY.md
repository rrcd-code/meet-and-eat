# Criar o repositório GitHub — meet-and-eat

## Configurações
- Nome: `meet-and-eat` · Visibilidade: Public · Branch padrão: `main`
- Descrição: `Meet & Eat — app Android que conecta pessoas por meio da gastronomia.`

## 1. Repositório
Criado vazio em https://github.com/rrcd-code/meet-and-eat (sem README). Por isso o primeiro commit da `main` é só um README mínimo; todo o resto entra por PR.

## 2. Ligar a pasta local e enviar o bootstrap por PR
No terminal (PowerShell ou Git Bash), dentro de `Desktop\Meat&Eat`:

```bash
git init
git branch -M main
git remote add origin https://github.com/rrcd-code/meet-and-eat.git

# commit inicial mínimo na main (única exceção)
git add README.md
git commit -m "chore: initial commit"
git push -u origin main

# bootstrap por branch + PR
git checkout -b chore/0-bootstrap
git add .
git status
```

Confira a lista: **não pode aparecer** `_private/`, PDF, `.env`, keystore ou dado pessoal. Se estiver correto:

```bash
git commit -m "chore: bootstrap Meet & Eat operation (M0 + M1 docs)"
git push -u origin chore/0-bootstrap
```

Abra o PR `chore/0-bootstrap → main` no GitHub. O Gatekeeper publica o relatório e você faz o merge.

## 3. Proteger a main
Settings → Rules → Rulesets → New branch ruleset para `main`, conforme `GITHUB-GOVERNANCE.md` (PR obrigatório com 0 aprovações, conversas resolvidas, sem force push, sem exclusão).

## Segurança de repositório público
- Apagar um segredo num commit posterior não o remove do histórico: revogue e troque imediatamente.
- Ative secret scanning, push protection e Dependabot.
