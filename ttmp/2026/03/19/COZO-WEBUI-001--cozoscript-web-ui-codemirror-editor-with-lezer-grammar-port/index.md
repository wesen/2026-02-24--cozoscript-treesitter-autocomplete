---
Title: 'CozoScript Web UI: CodeMirror Editor with Lezer Grammar Port'
Ticket: COZO-WEBUI-001
Status: active
Topics:
    - webui
    - codemirror
    - lezer
    - tree-sitter
    - cozoscript
    - syntax-highlighting
    - autocomplete
DocType: index
Intent: long-term
Owners: []
RelatedFiles:
    - Path: README.md
      Note: Project overview and existing documentation
    - Path: cozo_examples/01_basic.cozo
      Note: Test corpus for parser validation
    - Path: cozo_tui/cozo_tui.py
      Note: Python TUI with highlighting and autocomplete - reference implementation to port
    - Path: tree-sitter-cozoscript/grammar.js
      Note: Source of truth for CozoScript grammar - must be ported to Lezer
    - Path: tree-sitter-cozoscript/src/grammar.json
      Note: Generated grammar JSON - useful reference for node types
ExternalSources: []
Summary: ""
LastUpdated: 2026-03-19T14:00:41.16162637-04:00
WhatFor: ""
WhenToUse: ""
---


# CozoScript Web UI: CodeMirror Editor with Lezer Grammar Port

## Overview

<!-- Provide a brief overview of the ticket, its goals, and current status -->

## Key Links

- **Related Files**: See frontmatter RelatedFiles field
- **External Sources**: See frontmatter ExternalSources field

## Status

Current status: **active**

## Topics

- webui
- codemirror
- lezer
- tree-sitter
- cozoscript
- syntax-highlighting
- autocomplete

## Tasks

See [tasks.md](./tasks.md) for the current task list.

## Changelog

See [changelog.md](./changelog.md) for recent changes and decisions.

## Structure

- design/ - Architecture and design documents
- reference/ - Prompt packs, API contracts, context summaries
- playbooks/ - Command sequences and test procedures
- scripts/ - Temporary code and tooling
- various/ - Working notes and research
- archive/ - Deprecated or reference-only artifacts
