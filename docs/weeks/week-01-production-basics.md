# Week 1: Production basics

Branch: `week-01-production-basics` · Roadmap: phase 1

## Goal

Harden the single-server app before scaling it: config, logging, security headers, CORS, rate limiting, graceful shutdown, health checks, and the cart race conditions (#2, #3, #8, #9, #11 in ROADMAP.md).

## Plan

1. Env validation and config module
2. `pino` logging with request IDs
3. `helmet` + restricted CORS (Express and Socket.IO)
4. Rate limiting on `/api/auth/*`
5. Atomic cart updates + a test firing parallel requests
6. Graceful shutdown + `/health/live`, `/health/ready`

## What changed

_(fill in as we go)_

## What I learned

_(fill in as we go)_

## Open questions

_(fill in as we go)_
