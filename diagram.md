# Collaborative Exam Revision Platform - Project Diagram

This diagram visualizes the core concept of the platform, directly translating your ASCII layout into clean, reliable Mermaid diagrams.

---

## Concept Diagram (Exact Structure of Your Sketch)

```mermaid
flowchart TD
    Course["COURSE / EXAM"]

    %% Two main branches
    Course --> Personal["My Revision"]
    Course --> Community["Community"]

    %% Details under My Revision
    Personal --> P_Items["• My questions<br/>• My answers<br/>• My confidence"]

    %% Details under Community
    Community --> C_Items["• Class questions<br/>• Shared materials<br/>• Topics being revised"]

    %% Convergence into Collective Insight
    P_Items --> Insight["Collective Insight"]
    C_Items --> Insight

    %% Outcomes
    Insight --> Missing["'What am I missing?'"]
    Missing --> Better["Better Revision"]

    %% Clean Visual Styling
    classDef header fill:#e1f5fe,stroke:#0288d1,stroke-width:2px,color:#01579b,font-weight:bold;
    classDef pillar fill:#ede7f6,stroke:#7e57c2,stroke-width:2px,color:#4527a0,font-weight:bold;
    classDef content fill:#ffffff,stroke:#b0bec5,stroke-width:1px,color:#263238;
    classDef result fill:#e8f5e9,stroke:#43a047,stroke-width:2px,color:#1b5e20,font-weight:bold;

    class Course header;
    class Personal,Community pillar;
    class P_Items,C_Items content;
    class Insight,Missing,Better result;
```

---

## Alternative Card Style (Compact View)

If you prefer each branch as a unified card:

```mermaid
flowchart TD
    Course["COURSE / EXAM"]

    Course --> MyRev["My Revision<br/>──────────────────────<br/>• My questions<br/>• My answers<br/>• My confidence"]
    Course --> Comm["Community<br/>──────────────────────<br/>• Class questions<br/>• Shared materials<br/>• Topics being revised"]

    MyRev --> Insight["Collective Insight"]
    Comm --> Insight

    Insight --> Missing["'What am I missing?'"]
    Missing --> Better["Better Revision"]

    classDef header fill:#e1f5fe,stroke:#0288d1,stroke-width:2px,color:#01579b,font-weight:bold;
    classDef card fill:#f5f5f5,stroke:#9e9e9e,stroke-width:1.5px,color:#212121;
    classDef result fill:#e8f5e9,stroke:#43a047,stroke-width:2px,color:#1b5e20,font-weight:bold;

    class Course header;
    class MyRev,Comm card;
    class Insight,Missing,Better result;
```

---

### Original ASCII Reference
```text
                 COURSE / EXAM
                      │
          ┌───────────┴───────────┐
          │                       │
    My Revision              Community
          │                       │
   My questions             Class questions
   My answers               Shared materials
   My confidence            Topics being revised
          │                       │
          └───────────┬───────────┘
                      ↓
              Collective Insight
                      ↓
             "What am I missing?"
                      ↓
              Better Revision
```
