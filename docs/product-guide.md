# Fog Mode: product guide

Fog Mode tells a passenger who is changing trains whether they will make the connection, warns them when that changes,
suggests a later train and can keep their family informed. It is a hackathon prototype.

- Live app: https://zdhzao5y4cuy2f2eut25gczt3y0erqvu.lambda-url.ap-south-1.on.aws/ (demo: add `demo`)
- Plain-language problem statement: [problem-and-solution.md](problem-and-solution.md)

## 1. Features

| Feature | What the user gets |
|---|---|
| Journey setup | Two cards: first train (A → B) and next connection (B → C), with example journeys and search |
| Travel date | Today by default; a later date stays quiet until that day |
| Verdict | **You'll make it**, **It's tight** or **Plan another train** |
| Times | Expected arrival, time needed to change, next departure, platforms when known |
| Backup train | A later direct train, marked "needs a new ticket" |
| Ask for the delay | One tap (on time, 15, 30, 60, 120 min) when news is old and the connection is in doubt |
| Delay or cancelled | Report a delay, or a cancelled or blocked train, and undo it |
| Alerts | Phone notification, a brief on-screen pop-up and a Messages list under the bell |
| Share with family | One confirmed email address receives the important changes |
| Ticket help | Cautious steps to take when a connection is likely to be missed |
| Works offline | The open journey keeps estimating without signal, then syncs |
| Settings | English or Hindi; walking pace |
| Demo mode | A pretend clock with six scripted evenings |

Optional at setup: whether the two tickets are linked, and coach numbers.

## 2. Screens

| Screen | Purpose |
|---|---|
| Setup | Choose date, stations and trains |
| Answer | Verdict, route, times, backup, delay question, delay or cancel report |
| Messages (bell) | Notification button, family email, all messages |
| Settings (gear) | Language and walking pace |

## 3. Use cases

```mermaid
flowchart LR
  passenger([Passenger])

  subgraph app[Fog Mode]
    direction TB
    u1(Set up a journey)
    u2(See if they will make it)
    u3(Report delay or cancellation)
    u4(Turn on notifications)
    u6(Read messages)
    u8(Change language or pace)
    u7(End the journey)
    u5(Share with family)
    u10(Confirm and receive emails)
    u9(Recheck journeys)
  end

  family([Family member])
  clock([EventBridge schedule])

  passenger --- u1 & u2 & u3 & u4 & u6 & u8 & u7 & u5
  u10 --- family
  u9 --- clock
```

## 4. The passenger's journey

```mermaid
flowchart TD
  A([Pick date, stations and trains]) --> B[Watch my connection]
  B --> C[Before the travel day: shows the date and waits]
  C --> E[Verdict on screen]
  E --> F{What happens next?}
  F -->|Risk or platform changes| G[Alert: phone, pop-up, bell, family email]
  F -->|News is old and it matters| I[Asks how late the train is]
  F -->|Journey is over| J([End journey])
  G --> K[Screen updates]
  I --> K
  K --> E
```

## 5. How an answer is worked out

```mermaid
flowchart TD
  r[Latest delay<br/>reported, scripted or assumed] --> arr[Expected arrival]
  p[Platforms, coach,<br/>pace, rush hour] --> walk[Time to change]
  n[Next train<br/>timetable and any report] --> dep[Expected departure]
  arr & walk & dep --> spare[Spare time =<br/>departure - arrival - change]
  spare --> prob[Chance of making it,<br/>allowing for uncertainty]
  prob --> rules[Alert rules]
  rules --> verdict([Verdict and alerts])
```

The formulas and numbers are in [how-it-works.md](how-it-works.md). They are reasoned guesses, not fitted to real delays.

## 6. Verdict states

The percentage is the chance of making the connection. The passenger never sees it.

```mermaid
flowchart LR
  safe["Safe<br/><b>You'll make it</b>"]
  risk["At risk<br/><b>It's tight</b>"]
  miss["Likely miss<br/><b>Plan another train</b>"]

  safe <--> risk
  risk <--> miss

  classDef ok fill:#dcfce7,stroke:#15803d,color:#14532d
  classDef warn fill:#fef3c7,stroke:#b45309,color:#78350f
  classDef bad fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class safe ok
  class risk warn
  class miss bad
```

| From | To | When the chance is |
|---|---|---|
| Safe | At risk | below 80% |
| Safe or At risk | Likely miss | below 30% |
| Likely miss | At risk | 45% to under 90% |
| At risk or Likely miss | Safe | 90% or more |

A change is applied when
two different sets of reports support it, or it still holds after 10 minutes. It applies at once for a journey's first
answer, the passenger's own report, a cancellation, or a worsening that is urgent (chance below 10%, or arrival within
45 minutes).

## 7. Architecture

```mermaid
flowchart TD
  phone["Passenger's browser<br/>web app"]

  subgraph aws[AWS, Mumbai]
    url[Function URL]
    eb[EventBridge<br/>every minute]
    fn["Lambda<br/>pages, API, rechecks<br/>+ 2016 timetable"]
    db[(DynamoDB)]
    sns[SNS]
  end

  push[Browser push service]
  note([Phone notification])
  mail([Family inbox])

  phone -->|HTTPS| url --> fn
  eb --> fn
  fn <--> db
  fn --> push --> note
  fn --> sns --> mail
```

The logic in `src/core/` has no AWS or web code, so the same files run in Lambda, on a laptop and in the phone's
browser when offline.

## 8. Main sequences

### Setting up and watching
```mermaid
sequenceDiagram
  actor P as Passenger
  participant W as Web app
  participant L as Lambda
  participant D as DynamoDB
  P->>W: Choose date, stations, trains
  W->>L: Search trains and connections
  W->>L: Create journey
  L->>D: Save journey
  loop every 15 seconds while open
    W->>L: Ask for the latest answer
    L->>D: Read, and save if changed
    L-->>W: Verdict, times, backup, messages
  end
```

### A scheduled alert
```mermaid
sequenceDiagram
  participant E as EventBridge
  participant L as Lambda
  participant D as DynamoDB
  participant N as Push service
  participant S as SNS
  E->>L: Every minute
  L->>D: Read active journeys
  L->>L: Work out risk and apply alert rules
  alt something worth telling
    L->>D: Save the message
    L->>N: Phone notification
    L->>S: Family email, for the kinds family receive
  end
```

### Sharing with family
```mermaid
sequenceDiagram
  actor P as Passenger
  participant L as Lambda
  participant S as SNS
  actor F as Family member
  P->>L: Family email address
  L->>L: Check the daily and per-journey limits
  L->>S: Create topic and subscribe address
  S-->>F: Confirmation email
  F->>S: Confirm
  L->>S: Publish when the risk changes
  S-->>F: Journey update
  P->>L: End journey
  L->>S: Delete topic
```

### Losing signal
```mermaid
sequenceDiagram
  participant W as Web app
  participant L as Lambda
  W->>L: Online: fetch the offline pack
  Note over W,L: Signal lost
  W->>W: Run the same logic on saved data
  Note over W,L: Signal back
  W->>L: Send what happened (checked field by field)
  L-->>W: Recalculated answer
```

## 9. Data model

DynamoDB stores one item per journey. The related entities below are fields inside that item, except the timetable,
which is a file packaged with the app.

### A journey and what belongs to it
```mermaid
erDiagram
  direction LR
  JOURNEY ||--o{ ALERT : has
  JOURNEY ||--o{ USER_REPORT : receives
  JOURNEY ||--|| ALERT_STATE : tracks
  JOURNEY ||--o| PUSH_SUBSCRIPTION : "notifies through"
  JOURNEY ||--o| FAMILY_CHANNEL : "shares through"

  JOURNEY {
    string id PK
    string date
    string pace
    string linked
    string lang
    json cancelled
    boolean done
    number keepUntil
  }
  ALERT {
    number at
    string kind
    json data
  }
  USER_REPORT {
    string trainId
    number delayMin
    number observedAt
  }
  ALERT_STATE {
    string level
    string pending
    number pendingSince
  }
  PUSH_SUBSCRIPTION {
    string endpoint
    json keys
  }
  FAMILY_CHANNEL {
    string topic
  }
```

### The timetable
A journey points to two trains: the first leg and the next.

```mermaid
erDiagram
  direction LR
  JOURNEY }o--|{ TRAIN : uses
  TRAIN ||--|{ STOP : calls
  STATION ||--o{ STOP : "is at"

  TRAIN {
    string number PK
    string name
  }
  STOP {
    string stationCode FK
    number arrival
    number departure
  }
  STATION {
    string code PK
    string name
  }
```

Limit counters are separate items (`limit:...`) holding a hashed address or journey ID and a count.

## 10. API

| Method and path | Does |
|---|---|
| `GET /`, `/demo` | The web app |
| `GET /api/meta` | Demo scripts and the push key |
| `GET /api/search/trains`, `/api/search/stations` | Search |
| `GET /api/train`, `/api/connections` | A train's stops; connecting trains |
| `GET /api/scenario` | Demo clock settings |
| `POST /api/trips` | Create a journey |
| `GET /api/trips/{id}` | Whether it exists |
| `GET /api/trips/{id}/stream` | Latest answer |
| `POST /api/trips/{id}/check` | Recalculate at a given time |
| `POST /api/trips/{id}/report` | Delay, `cancelled` or `running` |
| `POST /api/trips/{id}/pack`, `/sync` | Offline data out and back |
| `POST /api/trips/{id}/push` | Register the phone for notifications |
| `POST /api/trips/{id}/family` | Invite a family email |
| `POST /api/trips/{id}/end` | Stop watching and sharing |

## 11. Privacy and security

- No accounts. A journey is identified by a long random ID; anyone who has it can view and change that journey.
- HTTPS for all traffic.
- The app's database stores a hash of a family address, not the address. SNS holds the address itself.
- Family email is sent only after confirmation: three tries per address and per journey each day, 20 a day in total.
- Data from phones is validated; only known push services are accepted.
- Before public use: sign-in, ownership checks, rate limits and a bot check.

## 12. Limits of the prototype

- No live train feed: real journeys assume 15 minutes late until told otherwise. Demo delays are invented.
- The timetable is from 2016; running days and seats are not checked.
- Cancellations and blocks must be reported by the passenger.
- Station layouts and change times are estimates; signal dead zones are simulated.
- The AWS account allows 10 requests at once, and the app has not been load-tested.
- The Hindi wording and ticket advice need checking.
