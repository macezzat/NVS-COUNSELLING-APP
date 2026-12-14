# NVS Student Counselling Office App

Web app for the Student Counselling Office of New Vision School (Bahrain): building supervision, attendance and student follow-up. Private repository.

- Requirements: `docs/REQUIREMENTS.md`
- Build plan: `docs/BUILD PLAN.md`
- Decisions: `docs/DECISIONS.md`
- Developer guide and commands: `CLAUDE.md`

Quick start (Node 26):

```
npm install
npm run db:start      # local PostgreSQL; put the printed DATABASE_URL in .env (see .env.example)
npm run db:migrate
npm run dev           # http://localhost:3000
```
