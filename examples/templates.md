@template EPIC

# {{timestamp: format YY.MM.DD}}-{{number}} {{title}}

## Definition

| Business Goal | {{goal: What is the main objective of this Epic?}} |
| :---- | :---- |
| Target Audience | {{audience: Who is this for? e.g., customers, admins, end users}} |
| Value Proposition | {{proposition: Why are we doing this? What problem does it solve?}} |

## Success Metrics (KPIs)

@foreach {{metrics}}

- [ ] {{description}}

@endforeach

## Key Features (Scope)

@foreach {{stories}}

- [ ] **Story {{number}} \- {{title: short description}}**  
  {{description: As …, want …,  so … Format (as-want-so keywords in bold)}}

@endforeach

## Notes

@foreach {{notes}}

* {{content: Any Technical Note or Business Requirement}}

@endforeach

---

@endtemplate

@template STORY

# {{timestamp: format YY.MM.DD}}-{{number}} {{title}}

## Definition

| As | {{as: User Description}} |
| :---- | :---- |
| I want to | {{want: What do it want to do?}} |
| For | {{for: What do it want to achieve?}} |

## Acceptance Criteria

@foreach {{requirements}}

- [ ] **Scenario {{number}} \- {{title: short description}}**  
  {{description: Given …, when …, then … Format (given-when-then keywords in bold). Other chain articles are valid like and-if}}

@endforeach

## Technical Notes / Dependencies

@foreach {{notes}}

* {{content: Any Relevant Note}}

@endforeach

---

@endtemplate
