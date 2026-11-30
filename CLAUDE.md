# CLAUDE.md - Development Guidelines

Development guidelines and best practices for this project.
---

## Follow KISS

- Write self-explanatory code with clear variable/function names
  * Minimize comment, favor human readability and maintainability
- Minimize external dependencies


## Follow YAGNI

Don't implement functionality until it's actually needed.
- Resist the urge to build features "just in case" they might be useful later
- Focus on current requirements, not hypothetical future needs
- Don't create abstract layers for one implementation
- Avoid premature optimization before measuring performance
- Don't build configuration systems until you need configurability
- Wait for actual use cases before adding flexibility
- Benefits: less code to maintain, faster delivery, lower complexity, easier to change


## Project spec

Read `SPEC.md` before implementing anything. It is the source of truth; update it in the same change when behaviour changes.
