# es-ip-sentinel — MVP моніторингу IP / DNSBL

Внутрішня служба моніторингу репутації приблизно 200 IP-адрес. Перевірки зазвичай раз на годину, незалежні інтервали для кожного списку. Ніяких платних API за замовчуванням, клієнтських порталів чи автоматичної зупинки розсилок.

## Стек

- Rust, Actix Web, async SQLx / Tokio, Hickory DNS, musl.
- PostgreSQL 18 (Alpine), міграції SQLx при запуску.
- HTML, CSS, Vanilla JS; Actix роздає статичні файли. Немає Node.js у збірці або runtime.
- Власний рекурсивний Unbound на Alpine 3.25.
- Docker Compose; збірка для linux/amd64 та linux/arm64.

### Старт на Docker-хості

Потрібні Docker Engine із Compose v2 і OpenSSL для генерації паролів.

```sh
sh scripts/init-env.sh
docker compose up -d --build
docker compose ps
docker compose logs -f app
```

Відкрити **http://127.0.0.1:8080**. Якщо сервіс на віддаленому сервері:

```sh
ssh -L 8080:127.0.0.1:8080 user@server
```

Прототип слухає **тільки loopback хоста за замовчуванням**. Вбудованої автентифікації в MVP немає. Не публікуйте порт на зовнішньому інтерфейсі без автентифікації, TLS і контролю доступу (VPN чи reverse proxy). PostgreSQL та Unbound не мають опублікованих портів. Для PG створюється окрема роль-власник БД без суперкористувацьких прав. Паролі генеруються незалежно й зберігаються в ігнорованому `.env` з обмеженими файловими правами.

### ARM64 / готові образи

Dockerfile використовує нативну цільову архітектуру контейнера (або емуляцію Buildx):
- amd64 → `x86_64-unknown-linux-musl`;
- arm64 → `aarch64-unknown-linux-musl`.

На першій збірці створюється lockfile всередині builder. **У цьому архіві Cargo.lock відсутній**, бо в середовищі підготовки Cargo недоступний. Для відтворюваних збірок перед публікацією згенеруйте й закомітьте Cargo.lock:

```sh
sh scripts/lock.sh
docker build --target test -t es-ip-sentinel-test .
# На машині з налаштованим Buildx і доступом до registry:
IMAGE=registry.example.com/team/es-ip-sentinel TAG=0.1.0 sh scripts/build-multiarch.sh
```

На дешевому ARM64-хості компілювати Rust не потрібно, якщо образи вже опубліковано:

```sh
export APP_IMAGE=registry.example.com/team/es-ip-sentinel:0.1.0
export UNBOUND_IMAGE=registry.example.com/team/es-ip-sentinel-unbound:0.1.0
docker compose -f compose.yaml -f compose.prebuilt.yaml pull
docker compose -f compose.yaml -f compose.prebuilt.yaml up -d --no-build
```

Buildx має працювати з обома архітектурами (нативні builder-ноди або QEMU/binfmt, налаштований оператором). Dockerfile перевіряє відсутність ELF INTERP та NEEDED у Rust-бінарнику. Rust builder використовує тег 1.100.1-alpine3.25; runtime і Unbound — Alpine 3.25.1. Для production бажано закріпити digest образів та оновлювати їх за графіком безпеки.

## Початкові налаштування UI

1. На сторінці **Провайдери** є вимкнені шаблони 0spam (основний DNSBL), Spamhaus ZEN public та ZEN DQS. Ніяких DNSBL-звернень не буде, поки відповідні провайдер і список не увімкнені.
2. Перевірити право використання, документацію, ліміти та потрібну DNS-зону.
3. Для DQS у вкладці **Налаштування** створити запис для Spamhaus з ключем `dqs_key`, значенням виданого ключа й позначкою секретності. Шаблон списку: `{dqs_key}.zen.dq.spamhaus.net`. Публічний ZEN та DQS — альтернативні способи доступу до подібних даних; не активувати обидва без потреби.
4. Для списку перевірити параметри контрольного запиту. У JSON-шаблоні Spamhaus вони задані:
   ```json
   {"test_positive_ip":"127.0.0.2","test_expected_codes":["127.0.0.2","127.0.0.4","127.0.0.10"]}
   ```
5. Натиснути «Тест» — це **реальний** контрольний DNS-запит, навіть для вимкненого списку. Для 0spam позитивний тест не заповнений: потрібні підтверджені тестові IP/коди. Якщо позитивний тест не налаштовано, моніторинг можливий, але негативні відповіді не мають незалежної перевірки доступу.
6. Увімкнути провайдер і потрібний список, імпортувати IP-адреси на сторінці **IP-адреси** (одна адреса або список до 2000 IPv4/IPv6). IP можна архівувати та відновлювати. Дублікати під час імпорту ігноруються.
7. Планувальник створює пари IP–список і випадково розподіляє нові перевірки в межах заданого інтервалу. Дія «Перевірити» ставить пари конкретного IP у чергу негайно.

**Spamhaus:** власний рекурсивний Unbound не дає права на безкоштовне комерційне використання. Публічні дзеркала обмежені fair use; DQS потребує відповідного дозволу/підписки. У прототипі немає платних облікових даних і не здійснюються запити без дії оператора. 200 IP × 24 перевірки = 4800 базових запитів на добу на один список, без контрольних перевірок та повторів. Перед активацією будь-якого провайдера перевірити допустимий обсяг для свого сценарію.

Документація:
- https://www.spamhaus.org/blocklists/dnsbl-fair-use-policy/
- https://docs.spamhaus.com/datasets/docs/source/10-data-type-documentation/datasets/040-zones.html
- https://docs.spamhaus.com/datasets/docs/source/70-access-methods/data-query-service/060-dqs-testing.html
- https://0spam.org/services
- https://0spam.org/Why-is-my-IP-listed

## Архітектура

```text
Browser -> Actix (REST API / static HTML)
              |--> PostgreSQL (configuration, state, history, events)
              |--> scheduler -> Hickory -> Unbound :5353 -> DNSBL zones
```

Конфігурація живе в PG. Додавання DNSBL-зони, кодів відповіді, таймаутів, retry та інтервалів через UI не вимагає перезбірки. Базовий engine тільки DNSBL за IP; інші engines (наприклад HTTP API) потребуватимуть окремого адаптера. Вбудований планувальник — один процес з advisory-lock у PG, максимум 4 паралельні перевірки в пакеті (16 пар), до 3 повторів виключно транспортних помилок. Збільшення паралельності чи кількості джерел потребує окремої оцінки лімітів.

### Таблиці

| Таблиця | Призначення |
| --- | --- |
| providers | ID, slug, назва, описи, посилання, enabled |
| blocklists | FK provider_id, engine, тип IP, DNS-зона, інтервал, таймаут, retry, пріоритет, settings JSONB |
| provider_settings | FK provider_id, ключ, JSONB-значення, secret |
| response_codes | FK blocklist_id (провайдер через список), тип, код, опис, результат, критичність, notify |
| monitored_ips | Унікальна inet-адреса, hostname, опис, enabled, archived_at |
| check_results | Історія DNS-перевірок, raw_response, тривалість, спроби, помилка |
| check_result_codes | Усі отримані коди з FK на правило та копією опису/статусу |
| ip_blocklist_state | Composite PK (ip_id, blocklist_id), стан, остання перевірка, успіх, зміна, next_check_at, errors |
| blocklist_health | Результат останнього контрольного запиту |
| status_events | Вхідні події зміни статусу, помилок та відновлення; підтвердження через UI |

Secrets зберігаються в PG за узгодженим підходом. Значення, позначені secret, не повертаються через API snapshot; ключ підставляється бекендом лише в DNS-шаблон. Це **не шифрування at-rest**: захищайте БД, backups, Docker host та доступ адмінів. DNS-питання з DQS-ключем передаються рекурсивним DNS способом; журнал запитів Unbound/Hickory вимкнено. Не вставляйте ключ напряму у видиму DNS-зону.

### Семантика перевірок

- DNSBL query = перевернуті октети IPv4 або нібли IPv6 + DNS-зона.
- Приймаємо всі A-коди, усуваємо дублікати; відомі коди інтерпретуються за БД.
- NXDOMAIN вважається not_listed тільки за активним правилом для цього DNS-коду. NODATA потребує окремого правила.
- Невідомі та суперечливі коди, DNS-помилки, неуспішний позитивний контроль не означають «чистий».
- Поточна репутація зберігає останній **підтверджений** результат; last_result_type, last_checked_at та consecutive_errors показують помилки останньої спроби.
- Позитивний контроль для налаштованих списків кешується в планувальнику 5 хвилин. Якщо тест провалено, звичайні перевірки списку пропускаються до наступного циклу. Це запобігає помилковій зміні статусу через доступ/резолвінг.
- Нові події з'являються при вході/виході зі списку, першій помилці/зміні типу помилки, відновленні після серії помилок. Сповіщення MVP — тільки вбудована стрічка подій; доставка Email/Telegram ще не реалізована.
- Архівовані та вимкнені записи не беруть участі в наступних перевірках. Результати запиту, уже запущеного до зміни налаштувань, можуть бути записані після вимкнення.

### Unbound

`unbound/unbound.conf`: один worker, 4 MiB message-cache / 8 MiB rrset-cache, TTL не збільшується, serve-expired вимкнено. Рекурсія до DNS root/авторитетних серверів, не forwarder. DNSSEC root.key ініціалізується unbound-anchor та зберігається у volume. DNS приймається тільки від loopback і виділеної bridge-мережі. Unbound працює від непривілейованого користувача на порту 5353.

Дозволити вихідний UDP/TCP 53 та TCP 443 для оновлення trust anchor. Не публікувати порт 5353. Якщо підмережа 172.29.53.0/24 конфліктує з вашою, змінити її **в обох файлах**: compose.yaml і unbound/unbound.conf. Unbound do-ip6=no для хоста без IPv6-маршруту; запити IPv6-адрес у DNSBL через IPv4 DNS підтримуються.

Перевірка резолвера без DNSBL:

```sh
docker compose exec unbound unbound-checkconf /etc/unbound/unbound.conf
docker compose exec unbound dig @127.0.0.1 -p 5353 . NS +dnssec
```

## Ресурси та збереження

На прототипі орієнтир — 1–2 ГБ RAM і 1–2 ядра (не виміряно). PostgreSQL обмежено 20 connections, shared_buffers=32 МіБ, work_mem=1 МіБ. Збірку робити окремо від дешевого хоста, бажано через CI. Обсяг історії залежить від кількості списків та періоду зберігання; автоматичного видалення перевірок поки немає.

Резервне копіювання перед оновленням:

```sh
umask 077
docker compose exec -T postgres pg_dump -U postgres -d es-ip-sentinel -Fc > es-ip-sentinel.dump
```

Не виконувати `docker compose down -v`, якщо потрібні історія та налаштування. Міграції виконує app під час запуску.

## API

JSON REST під `/api`. GET: health, snapshot, history, events. Історія/події підтримують ip_id, blocklist_id, limit (до 500), before_id. POST: providers, blocklists, provider-settings, response-codes, ips, ips/bulk; для оновлення передати `id` в JSON. POST ips/{id}/check, blocklists/{id}/test, events/{id}/ack. Модифікаційні маршрути вимагають заголовок `X-IP-Sentinel: 1`; це захист від простих cross-site запитів, **не автентифікація**.

## Перевірки

- `node --check static/app.js` — синтаксис JS.
- `node scripts/ui-dom-test.cjs` — тест DOM-моделі, навігація, вкладки, форми та payload; ніяких Node.js-залежностей.
- `scripts/ui-smoke.cjs` — необов'язковий тест реального інтерфейсу через Playwright/Chromium, використовує локальний mock API і зарезервовані документаційні IP. Запуск на dev-машині з Playwright, `CHROMIUM_PATH` за потреби.
- `cargo test` — тести DNS query construction, IPv4/IPv6, підстановок, множинних відповідей, помилок і NXDOMAIN.
- `sh scripts/smoke.sh` — Docker build/test, міграції, старт контейнерів, health/snapshot, unbound-checkconf. Не активує вимкнені DNSBL.
- Під час підготовки перевірено JS, DOM-модель, shell і YAML; Cargo/Rust, Docker, PostgreSQL, Unbound та робочий Chromium у цьому середовищі недоступні. **Rust-збірка, міграції, ARM/AMD64 images та end-to-end DNS не були виконані.** Тест Playwright не зміг стартувати через відсутній Chromium binary. Перед розгортанням запустити smoke і перевірку на обох архітектурах.

Відкладено за домовленістю: SPF-імпорт і PMTA/VMTA. Не реалізовано клієнтського доступу, автоматичної зупинки розсилок, нових не-DNSBL engines та зовнішнього надсилання сповіщень.
