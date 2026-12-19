---
title: 'Working as a senior engineer before the title'
description: 'What I learned over six years of engineering, in India and the US: knowing, working, and being seen.'
pubDate: 'Nov 30 2026'
category: 'career'
accent: 'before'
cover: ../../assets/covers/senior-before-the-title-cover.webp
coverCard: ../../assets/covers/senior-before-the-title-card.webp
coverAlt: "Four astronauts roped together cross a glacier; the one in front, gold visor, points out the route while the others follow in his footsteps."
ogImage: /og/senior-before-the-title.jpg
pullQuote: 'Ten years can be one year, repeated ten times.'
coverCaption: "The one in front finds the route. Nobody gave him a badge for it."
marginNote: "Stuck for 30–60 minutes? Ask for help."
---

> Goal: work as a strong senior engineer *before* the title, not after.

  

## 0. Core idea

  

You don't become a senior engineer by accumulating years. You become one by **already working as one**. Someone with 10 years of experience may have repeated 1 year of experience 10 times, while someone else has 3 years of continuous senior-level work.

  

Senior engineers are good at three things:

  

1. **Knowing**: domain, code, systems

2. **Working**: planning, time, ambiguity, delivery

3. **Being seen**: communication, visibility, trust

  

---

  

## 1. Knowing

  

### 1.1 Domain knowledge

  

Domain knowledge is **not** how to write code in a language. It is knowing the rules, workflows, edge cases and vocabulary.

  

> Example: knowing how to build an HTTPS service in C++ is a skill. Knowing how that service fits with other services, how it behaves, and where it breaks is domain knowledge.

  

When you join a team or a new service:

  

- Understand what the team works on, what it offers, how it offers it, and who the users are.

- Find the **entry points and exits** of the system in the ecosystem.

- Draw architecture diagrams (Excalidraw). Learn patterns and system design. Develop a taste for how things should be done.

- Know who works on what and who is the point of contact for what.

  

### 1.2 Reading code

  

Software engineering is the movement of data from one point to another.

  

[How to read code (video)](https://www.youtube.com/watch?v=4t8QcDdrL6Y)

  

1. Start at the **entry point**.

2. Read the **tests first** to see what is supported and what to expect.

3. **Follow the data**, not the functions.

4. **Skip what's not needed**, unless it changes the data, blocks the flow, or explains a bug you're investigating.

5. Read **one failure path** to see what it might get wrong.

6. **Compress your understanding to one line.**

  

### 1.3 Approaching any problem

  

1. Understand the available information.

2. Gather the missing information.

3. Define the problem.

4. Define a clear, simple approach.

5. Define a goal.

6. Act with urgency to achieve it.

  

### 1.4 Industry and customers

  

- Help your customers and understand their needs.

- Follow what's new in the industry, your company and your domain. Ask how it could improve your systems.

  

---

  

## 2. Working

  

### 2.1 Writing code and running projects

  

**Plan in proportion to risk.** Small, reversible changes need little planning. Large or hard-to-undo ones need a design doc.

  

- Write **RFCs** (Request for Comments) and **ADRs** (Architecture Decision Records).

- `Requirements.md`: what is a must, and how it should work.

- `Architecture.md`: the overall architecture of the system.

- **Test suite**: invest in a good-quality one.

- Write function signatures first.

  

### 2.2 Prioritizing

  

Prioritize by **urgency and importance**. Protect time for important-but-not-urgent work (learning a service deeply, writing docs). I keep a small [free Eisenhower matrix planner](/planner/) for exactly this.

  

![Urgent vs. important matrix: do now, plan it, hand off, drop it](/images/priority-matrix.png)

  

### 2.3 Time management (timeboxing)

  

- Set aside a fixed amount of time for each task.

- Learn to estimate. **Don't underestimate** how long a task takes. Add a buffer (about 1.5x your first guess).

- Break big tasks into smaller units of work.

- Leave time for interruptions and reactive tasks.

- Don't over-schedule. Limit tasks per day and plan the whole week.

- **Stuck rule:** if stuck for 30-60 minutes, ask for help.

- **Weekly review (Friday):** What did I plan? What did I finish? Where did the time go?

  

### 2.4 Bias to action

  

Deliver **good results quickly** instead of targeting perfection.

  

- *Good* = correct, tested, and safe to change later.

- *Quickly* = ship in small pieces.

  

### 2.5 Handling ambiguity (regular work for a senior)

  

**Make three lists:**

  

- **Known**: verified facts

- **Assumed**: what you think is true but haven't checked

- **Unknown**: open questions

  

**How to resolve it:**

  

1. Look up what you can (code, docs, logs) first.

2. **Ask questions, but propose.** Bring your assumption and a deadline: *"I'll proceed with X unless told otherwise by Friday."*

3. Write a doc: problem, options, what we know, assumptions, recommendation. Share it for team review (RFC).

4. Prototype a small sample to test the riskiest assumption.

5. **Write assumptions down** in the ticket or doc.

6. Don't stay blocked on exploration for too long. Ask for help.

  

**Escalate** when stakeholders conflict, the decision is hard to undo and beyond your authority, or you've hit your timebox. Bring options, trade-offs and a recommendation.

  

---

  

## 3. Being seen

  

### 3.1 Visibility

  

Once you can deliver reliably, **ask for harder, higher-impact work and make it visible.** Visibility multiplies good delivery. It doesn't replace it.

  

### 3.2 Communication

  

- Reply to every request within X hours, even with *"I'll look at this by Y."*

- Send a short end-of-day status.

- Chase blocked items with a specific ask and a date. Escalate through your TL if stalled.

- Learn presentation skills. For a second review: show *feedback → what I did*, only what changed, and a clear ask.

  

### 3.3 Writing

  

- Write a one-page doc before any non-trivial change.

- Record each decision: problem, options, choice, why.

  

---

  

## 4. Still to add (senior behaviors)

  

- [ ] **Trade-offs and judgment**: for every decision, what do we gain and give up?

- [ ] **Operational ownership**: on-call, incidents, postmortems, monitoring.

- [ ] **Mentoring and code review.**

- [ ] **Simplicity**: the simplest design that works.

  

---

  

## 5. Daily and weekly habits

  

**Daily**

- Pick 3 priorities for the day.

- Review open items and calendar.

- Send an end-of-day status.

  

**Weekly**

- Plan the week (with buffer for interruptions).

- Friday review: planned vs. finished, where time went.

- Update the open-items list. Chase pending replies.