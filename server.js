'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'images', 'screenshots');
const DB_PATH = path.join(DATA_DIR, 'pin.sqlite');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_JSON_BYTES = 7 * 1024 * 1024;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS team_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    project_role TEXT NOT NULL,
    group_name TEXT NOT NULL,
    photo TEXT,
    description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'member', 'user')),
    team_id INTEGER UNIQUE REFERENCES team_members(id) ON DELETE SET NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_login TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blog_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date_text TEXT NOT NULL,
    date_sort TEXT NOT NULL,
    role TEXT NOT NULL,
    title TEXT NOT NULL,
    authors TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS modules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    status_key TEXT NOT NULL,
    description TEXT NOT NULL,
    features_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS screenshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    caption TEXT NOT NULL,
    filename TEXT NOT NULL,
    created_at TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_blog_date ON blog_posts(date_sort DESC);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
`);

const nowIso = () => new Date().toISOString();
const hashPassword = (password, salt = crypto.randomBytes(16).toString('hex')) => ({
    salt,
    hash: crypto.scryptSync(password, salt, 64).toString('hex')
});
const verifyPassword = (password, salt, expectedHash) => {
    try {
        const actual = crypto.scryptSync(password, salt, 64);
        const expected = Buffer.from(expectedHash, 'hex');
        return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    } catch {
        return false;
    }
};

const initialTeam = [
    ['Леонова Анастасия', 'Проект-менеджер-разработчик', 'ПИЭ-23', 'leonova.jpg', 'Координация проекта и контроль выполнения задач.'],
    ['Вадим Алимов', 'Младший проектный менеджер', 'МОАИС-25', 'alimov.jpg', 'Помощь в планировании и организации командной работы.'],
    ['Ямщиков Юрий', 'Аналитик', 'ПМИб-23', 'yamshikov.jpg', 'Анализ предметной области, формирование требований и проверка их согласованности.'],
    ['Исаев Никита', 'Аналитик', 'ПМИб-25', 'isaev.jpg', 'Сбор и структурирование требований к функциональности сервиса.'],
    ['Лялин Олег', 'Проектировщик', 'ИВТ-24', 'lalin.jpg', 'Проектирование структуры приложения и пользовательских сценариев.'],
    ['Леонов Елисей', 'Проектировщик', 'МОАИС-25', 'elisey.jpg', 'Проработка архитектуры и структуры интерфейса.'],
    ['Герасимов Дмитрий', 'Тестировщик', 'МОАИС-24', 'gerasimov.jpg', 'Подготовка сценариев и проверка работы приложения.'],
    ['Климов Артем', 'Тестировщик', 'ПМИб-25', 'klimov.jpg', 'Проверка пользовательских сценариев и фиксация ошибок.'],
    ['Смирнова Ангелина', 'Разработчик-проектный менеджер', 'ПИЭ-23', 'angelina.jpg', 'Разработка компонентов и участие в координации работ.'],
    ['Дорофеев Игорь', 'Разработчик', 'МОАИС-23', 'dorofeef.jpg', 'Реализация программных компонентов приложения.'],
    ['Шаплов Данил', 'Разработчик', 'ПМИб-25', 'shaplov.jpg', 'Реализация и проверка функциональных компонентов.']
];

const teamCount = db.prepare('SELECT COUNT(*) AS count FROM team_members').get().count;
if (teamCount === 0) {
    const insertTeam = db.prepare(`INSERT INTO team_members(name, project_role, group_name, photo, description)
        VALUES (?, ?, ?, ?, ?)`);
    for (const member of initialTeam) insertTeam.run(...member);
}
const seedAccounts = [
    { username: 'admin', email: 'admin@pin.local', displayName: 'Администратор PiN', role: 'admin', teamId: null, password: 'PiN-Admin-2026!' },
    { username: 'anastasia', displayName: 'Леонова Анастасия', role: 'member', teamIndex: 1, password: 'Anastasia-PiN-26!' },
    { username: 'vadim', displayName: 'Вадим Алимов', role: 'member', teamIndex: 2, password: 'Vadim-PiN-2026!' },
    { username: 'yura', displayName: 'Ямщиков Юрий', role: 'member', teamIndex: 3, password: 'Yura-PiN-2026!' },
    { username: 'nikita', displayName: 'Исаев Никита', role: 'member', teamIndex: 4, password: 'Nikita-PiN-26!' },
    { username: 'oleg', displayName: 'Лялин Олег', role: 'member', teamIndex: 5, password: 'Oleg-PiN-2026!' },
    { username: 'elisey', displayName: 'Леонов Елисей', role: 'member', teamIndex: 6, password: 'Elisey-PiN-26!' },
    { username: 'dmitry', displayName: 'Герасимов Дмитрий', role: 'member', teamIndex: 7, password: 'Dmitry-PiN-26!' },
    { username: 'artem', displayName: 'Климов Артем', role: 'member', teamIndex: 8, password: 'Artem-PiN-2026!' },
    { username: 'angelina', displayName: 'Смирнова Ангелина', role: 'member', teamIndex: 9, password: 'Angelina-PiN-26!' },
    { username: 'igor', displayName: 'Дорофеев Игорь', role: 'member', teamIndex: 10, password: 'Igor-PiN-2026!' },
    { username: 'danil', displayName: 'Шаплов Данил', role: 'member', teamIndex: 11, password: 'Danil-PiN-2026!' }
];

const findTeamIdByIndex = (index) => db.prepare('SELECT id FROM team_members ORDER BY id LIMIT 1 OFFSET ?').get(index - 1)?.id || null;
const insertUser = db.prepare(`INSERT OR IGNORE INTO users
    (username, email, display_name, password_salt, password_hash, role, team_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
for (const account of seedAccounts) {
    const credentials = hashPassword(account.password);
    const teamId = account.teamId ?? (account.teamIndex ? findTeamIdByIndex(account.teamIndex) : null);
    insertUser.run(
        account.username,
        account.email || `${account.username}@pin.local`,
        account.displayName,
        credentials.salt,
        credentials.hash,
        account.role,
        teamId,
        nowIso()
    );
}

// Обновляем роли уже созданных демонстрационных аккаунтов, не меняя их пароли.
const updateSeedAccount = db.prepare('UPDATE users SET role = ?, team_id = ? WHERE username = ? COLLATE NOCASE');
for (const account of seedAccounts) {
    const teamId = account.teamId ?? (account.teamIndex ? findTeamIdByIndex(account.teamIndex) : null);
    updateSeedAccount.run(account.role, teamId, account.username);
}

const blogCount = db.prepare('SELECT COUNT(*) AS count FROM blog_posts').get().count;
if (blogCount === 0) {
    const posts = [
        {
            date: '04.09.2026 - 06.09.2026', dateSort: '2026-09-06', role: 'Проект-менеджер',
            title: 'Концепция проекта и расчёты по методике COCOMO II',
            authors: 'Леонова Анастасия - Проект-менеджер',
            body: 'Разработана концепция интерактивной карты «PiN» для поиска малопопулярных локаций и построения маршрутов. Определена целевая аудитория: творческая молодёжь, исследователи и горожане. Рассчитанная трудоёмкость составила 26,4 чел./мес. (4013 человеко-часов), а расчётная длительность - 4,2 месяца при штате из 11 человек. Сформированы детальный план работ и распределение ресурсов.'
        },
        {
            date: '04.09.2026 - 10.09.2026', dateSort: '2026-09-10', role: 'Аналитик',
            title: 'Предпроектное обследование и спецификация требований',
            authors: 'Ямщиков Юрий, Исаев Никита - Аналитики',
            body: 'Описана предметная область геоинформационных веб-сервисов. Выбран метод сбора требований - интервью с заказчиком. Проведён анализ аналогов Komoot, WalksWays и Clio. По результатам сформирована спецификация функциональных и нефункциональных требований к сервису.'
        },
        {
            date: '11.09.2026 - 16.09.2026', dateSort: '2026-09-16', role: 'Аналитик + Проектировщик',
            title: 'Проектирование структуры БД и архитектуры',
            authors: 'Ямщиков Юрий, Исаев Никита, Лялин Олег, Леонов Елисей',
            body: 'Спроектирована даталогическая модель базы данных из семи взаимосвязанных таблиц: User, Location, Route, Route_Location, Media, Comment и Verification. Предусмотрены связи между объектами и индексы на внешних ключах. Определены входные и выходные данные, подготовлены структурные схемы приложения и черновой прототип пользовательского интерфейса.'
        },
        {
            date: '17.09.2026 - 20.09.2026', dateSort: '2026-09-20', role: 'Аналитик + Тестировщик',
            title: 'Приёмочное тестирование и критерии готовности',
            authors: 'Герасимов Дмитрий, Климов Артем, Ямщиков Юрий',
            body: 'Определены критерии оценки готовности приложения. Подготовлены тест-кейсы и чек-листы для проверки пользовательских сценариев: работа с картой, фильтрация по уединённости, модерация материалов и переход к внешним навигаторам.'
        },
        {
            date: '29.12.2026', dateSort: '2026-12-29', role: 'Команда разработки',
            title: 'Подготовка веб-приложения к демонстрации',
            authors: 'Команда PiN',
            body: 'Подготовлена серверная часть на Node.js и база данных SQLite. Реализованы регистрация, вход и выход из аккаунта, разграничение ролей, административное управление материалами, раздел статистики и обработка неизвестных адресов. Проект готовится к локальной демонстрации и дальнейшему размещению.'
        }
    ];
    const insertPost = db.prepare(`INSERT INTO blog_posts(date_text, date_sort, role, title, authors, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const post of posts) {
        insertPost.run(post.date, post.dateSort, post.role, post.title, post.authors, post.body, nowIso());
    }
}

const moduleCount = db.prepare('SELECT COUNT(*) AS count FROM modules').get().count;
if (moduleCount === 0) {
    const defaultModules = [
        {
            number: 'Модуль 01', title: 'Каталог локаций и интерактивная карта', status: 'В проектировании', statusKey: 'planned',
            description: 'Основной пользовательский раздел для поиска и просмотра городских объектов.',
            features: ['Просмотр локаций на карте', 'Категории и фильтр по уровню уединённости', 'Карточки с описанием и фотографиями']
        },
        {
            number: 'Модуль 02', title: 'Пользователи и права доступа', status: 'Реализован', statusKey: 'done',
            description: 'Серверная регистрация, авторизация и разграничение прав доступа.',
            features: ['Регистрация с проверкой логина и электронной почты', 'Вход и выход с серверной сессией', 'Роли: гость, пользователь, участник команды и администратор']
        },
        {
            number: 'Модуль 03', title: 'Конструктор маршрутов', status: 'В проектировании', statusKey: 'planned',
            description: 'Подготовка пользовательских прогулочных маршрутов на основе выбранных мест.',
            features: ['Добавление локаций в маршрут', 'Изменение порядка точек', 'Сохранение и публикация маршрута']
        },
        {
            number: 'Модуль 04', title: 'Отзывы и модерация', status: 'Запланирован', statusKey: 'planned',
            description: 'Механизм обратной связи и проверки пользовательских материалов.',
            features: ['Комментарии и оценки мест', 'Отправка материалов на проверку', 'Модерация контента администратором']
        },
        {
            number: 'Модуль 05', title: 'Административная панель', status: 'Реализован частично', statusKey: 'progress',
            description: 'Управление учётными записями, новостями проекта и описанием модулей.',
            features: ['Создание и блокировка учётных записей', 'Добавление, редактирование и удаление записей блога', 'Управление функциональными модулями и скриншотами']
        },
        {
            number: 'Модуль 06', title: 'Аналитика и статистика', status: 'Реализован', statusKey: 'done',
            description: 'Сводные показатели проекта и данные по активности пользователей.',
            features: ['Количество аккаунтов и участников команды', 'Распределение учётных записей по ролям', 'История регистрации и количество материалов']
        }
    ];
    const insertModule = db.prepare(`INSERT INTO modules(number, title, status, status_key, description, features_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const item of defaultModules) {
        insertModule.run(item.number, item.title, item.status, item.statusKey, item.description, JSON.stringify(item.features), nowIso());
    }
}


// Дополняем блог и приводим стандартные модули к фактическому составу PiN.
db.exec(`
CREATE TABLE IF NOT EXISTS app_migrations (
    migration_key TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
);
`);

const contentMigrationKey = '2026-12-29-blog-and-modules-v1';
const migrationApplied = db.prepare('SELECT migration_key FROM app_migrations WHERE migration_key = ?').get(contentMigrationKey);

if (!migrationApplied) {
    db.exec('BEGIN IMMEDIATE');
    try {
        // Убираем только автоматически созданную запись о подготовке сайта, а не работу команды.
        db.prepare(`DELETE FROM blog_posts
            WHERE title = ? AND created_by IS NULL`).run('Подготовка веб-приложения к демонстрации');

        const additionalPosts = [
            {
                date: '17.09.2026 - 21.09.2026',
                dateSort: '2026-09-21',
                role: 'Аналитик и проектировщик',
                title: 'Первичное руководство разработчика: структура проекта',
                authors: 'Ямщиков Юрий, Исаев Никита, Лялин Олег, Леонов Елисей',
                body: 'Подготовлена первая версия руководства разработчика. В документе описана структура проекта, назначение основных частей и расположение frontend и backend. Отдельно указаны основные технологии, с которыми работает команда. Руководство подготовили аналитики и проектировщики, чтобы разработчикам было проще ориентироваться в проекте.'
            },
            {
                date: '17.09.2026 - 01.10.2026',
                dateSort: '2026-10-01',
                role: 'Разработка и тестирование',
                title: 'Спринт 1. Первый прототип и начало разработки',
                authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
                body: 'С 17.09 по 21.09 команда разработала прототип. С 21.09 по 29.09 выполнялась разработка программного продукта. Герасимов Дмитрий и Климов Артем подготовили план тестирования, тестовые сценарии и результаты проверок. Смирнова Ангелина и Исаев Никита завершили окончательную версию руководства разработчика. Спринт завершился 01.10.2026.'
            },
            {
                date: '02.10.2026 - 15.10.2026',
                dateSort: '2026-10-15',
                role: 'Разработка и тестирование',
                title: 'Спринт 2. Следующая версия прототипа и проверка функций',
                authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
                body: 'В начале спринта команда подготовила очередную версию прототипа. Затем продолжилась разработка программного продукта. В конце цикла Герасимов Дмитрий и Климов Артем выполнили тестирование, подготовили сценарии и зафиксировали результаты. Смирнова Ангелина и Исаев Никита продолжили работу над руководством разработчика. Спринт проходил с 02.10 по 15.10.2026.'
            },
            {
                date: '16.10.2026 - 29.10.2026',
                dateSort: '2026-10-29',
                role: 'Разработка и тестирование',
                title: 'Спринт 3. Разработка программного продукта',
                authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
                body: 'В рамках третьего спринта команда завершила очередной этап работы над прототипом и продолжила разработку программного продукта. После разработки Герасимов Дмитрий и Климов Артем выполнили запланированные проверки и оформили результаты тестирования. Смирнова Ангелина и Исаев Никита обновили руководство разработчика. Период спринта: 16.10-29.10.2026.'
            },
            {
                date: '30.10.2026 - 12.11.2026',
                dateSort: '2026-11-12',
                role: 'Разработка и тестирование',
                title: 'Спринт 4. Очередной цикл разработки и тестирования',
                authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
                body: 'С 30.10 по 01.11 команда работала над прототипом, после чего с 01.11 по 09.11 продолжалась разработка программного продукта. Герасимов Дмитрий и Климов Артем провели тестирование и зафиксировали результаты. Смирнова Ангелина и Исаев Никита подготовили очередное обновление руководства разработчика. Спринт завершился 12.11.2026.'
            },
            {
                date: '13.11.2026 - 26.11.2026',
                dateSort: '2026-11-26',
                role: 'Разработка и тестирование',
                title: 'Спринт 5. Продолжение реализации проекта',
                authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
                body: 'В пятом спринте команда подготовила новую версию прототипа и продолжила разработку программного продукта. По завершении разработки Герасимов Дмитрий и Климов Артем выполнили тестовые сценарии и оформили результаты проверок. Смирнова Ангелина и Исаев Никита внесли очередные изменения в руководство разработчика. Период спринта: 13.11-26.11.2026.'
            },
            {
                date: '27.11.2026 - 10.12.2026',
                dateSort: '2026-12-10',
                role: 'Разработка и тестирование',
                title: 'Спринт 6. Завершение шестого цикла работ',
                authors: 'Лялин Олег, Леонов Елисей, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Исаев Никита',
                body: 'В шестом спринте команда выполнила очередной цикл разработки прототипа и программного продукта. Герасимов Дмитрий и Климов Артем провели тестирование, подготовили сценарии и записали результаты. Смирнова Ангелина и Исаев Никита обновили руководство разработчика. Спринт проходил с 27.11 по 10.12.2026.'
            },
            {
                date: '17.09.2026 - 23.12.2026',
                dateSort: '2026-12-23',
                role: 'Разработка и тестирование',
                title: 'Общий этап разработки и тестирования программного продукта',
                authors: 'Леонова Анастасия, Герасимов Дмитрий, Климов Артем, Смирнова Ангелина, Дорофеев Игорь, Шаплов Данил, Лялин Олег, Леонов Елисей',
                body: 'Общий этап включал разработку прототипов, работу над программным продуктом и проверку выполненных изменений. Работы были разделены на шесть спринтов с 17.09 по 10.12.2026. В каждом цикле команда занималась прототипом и разработкой, тестировщики проверяли результат, а руководство разработчика обновлялось. В календарном плане для общего этапа указан период с 17.09 по 23.12.2026 и статус «Выполняется».'
            }
        ];

        const hasPost = db.prepare('SELECT id FROM blog_posts WHERE title = ? LIMIT 1');
        const insertPost = db.prepare(`INSERT INTO blog_posts
            (date_text, date_sort, role, title, authors, body, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`);
        for (const post of additionalPosts) {
            if (!hasPost.get(post.title)) {
                insertPost.run(post.date, post.dateSort, post.role, post.title, post.authors, post.body, nowIso());
            }
        }

        const updatedModules = [
            {
                number: 'Модуль 01',
                title: 'Интерактивная карта',
                status: 'Базовая часть реализована',
                statusKey: 'progress',
                description: 'Клиентская часть PiN построена на React и Leaflet. Карта используется для просмотра городских локаций.',
                features: [
                    'Frontend на React',
                    'Отображение карты с помощью Leaflet',
                    'Получение данных о локациях через API'
                ]
            },
            {
                number: 'Модуль 02',
                title: 'Каталог локаций и пользовательские заявки',
                status: 'Реализован',
                statusKey: 'done',
                description: 'Backend предоставляет API для получения и создания объектов. Пользователь может запросить список собственных заявок.',
                features: [
                    'GET /api/items/ - получение объектов',
                    'POST /api/items/ - добавление объекта',
                    'GET /api/items/?mine=1 - список своих заявок'
                ]
            },
            {
                number: 'Модуль 03',
                title: 'Регистрация и авторизация',
                status: 'Реализован',
                statusKey: 'done',
                description: 'В backend предусмотрен API для создания учётной записи и входа пользователя.',
                features: [
                    'Регистрация и вход через /api/auth/',
                    'Проверка данных при входе',
                    'Разделение обычного пользователя и модератора в демонстрационной версии'
                ]
            },
            {
                number: 'Модуль 04',
                title: 'Проверка и модерация локаций',
                status: 'Основные операции реализованы',
                statusKey: 'done',
                description: 'Для объектов предусмотрены отдельные действия проверки и принятия решения модератором.',
                features: [
                    'Подтверждение объекта через /verify/',
                    'Одобрение объекта через /approve/',
                    'Отклонение объекта через /reject/'
                ]
            },
            {
                number: 'Модуль 05',
                title: 'Построение маршрутов',
                status: 'Прототип',
                statusKey: 'progress',
                description: 'В проекте описан пример поиска кратчайшего пути с использованием pgRouting. Для полноценного расчёта нужно загрузить дорожную сеть и построить топологию.',
                features: [
                    'API /api/routing/shortest-path/',
                    'Заготовка модели RoadEdge для дорожных сегментов',
                    'Требуется загрузка OSM-данных и настройка топологии'
                ]
            },
            {
                number: 'Модуль 06',
                title: 'Backend и хранение геоданных',
                status: 'Основа проекта настроена',
                statusKey: 'progress',
                description: 'Серверная часть проекта основана на Django и GeoDjango, данные хранятся в PostgreSQL с расширением PostGIS.',
                features: [
                    'Django и GeoDjango для серверной части',
                    'PostgreSQL и PostGIS для хранения геоданных',
                    'GDAL, GEOS и PROJ для работы с географическими данными'
                ]
            }
        ];

        const updateModule = db.prepare(`UPDATE modules
            SET title = ?, status = ?, status_key = ?, description = ?, features_json = ?, updated_at = ?
            WHERE id = ?`);
        const findModule = db.prepare('SELECT id FROM modules WHERE number = ? ORDER BY id LIMIT 1');
        const insertModule = db.prepare(`INSERT INTO modules
            (number, title, status, status_key, description, features_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`);

        for (const item of updatedModules) {
            const existing = findModule.get(item.number);
            if (existing) {
                updateModule.run(item.title, item.status, item.statusKey, item.description,
                    JSON.stringify(item.features), nowIso(), existing.id);
            } else {
                insertModule.run(item.number, item.title, item.status, item.statusKey,
                    item.description, JSON.stringify(item.features), nowIso());
            }
        }

        const plannedModules = [
            {
                title: 'Поиск и фильтрация локаций',
                status: 'Запланирован',
                statusKey: 'planned',
                description: 'Раздел для отбора мест по параметрам, которые важны пользователю при планировании прогулки.',
                features: [
                    'Поиск локаций по названию',
                    'Фильтр по категориям объектов',
                    'Отбор мест по уровню уединённости'
                ]
            },
            {
                title: 'Комментарии и оценки',
                status: 'Запланирован',
                statusKey: 'planned',
                description: 'Возможность оставлять отзывы о местах и получать обратную связь от других пользователей.',
                features: [
                    'Комментарии к карточкам локаций',
                    'Оценка посещённых мест',
                    'Проверка пользовательских материалов перед публикацией'
                ]
            }
        ];

        const findModuleByTitle = db.prepare('SELECT id FROM modules WHERE title = ? LIMIT 1');
        const existingNumbers = db.prepare('SELECT number FROM modules').all().map(row => row.number);
        let nextModuleNumber = existingNumbers.reduce((max, value) => {
            const match = String(value).match(/(\d+)$/);
            return match ? Math.max(max, Number(match[1])) : max;
        }, 0) + 1;

        for (const item of plannedModules) {
            if (findModuleByTitle.get(item.title)) continue;
            const number = `Модуль ${String(nextModuleNumber).padStart(2, '0')}`;
            nextModuleNumber += 1;
            insertModule.run(number, item.title, item.status, item.statusKey,
                item.description, JSON.stringify(item.features), nowIso());
        }

        db.prepare('INSERT INTO app_migrations(migration_key, applied_at) VALUES (?, ?)')
            .run(contentMigrationKey, nowIso());
        db.exec('COMMIT');
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
}


const textColumns = [
    ['team_members', ['name', 'project_role', 'group_name', 'description']],
    ['blog_posts', ['date_text', 'role', 'title', 'authors', 'body']],
    ['modules', ['number', 'title', 'status', 'description', 'features_json']]
];
const longDash = String.fromCharCode(0x2014);
const mediumDash = String.fromCharCode(0x2013);
for (const [table, columns] of textColumns) {
    for (const column of columns) {
        db.prepare(`UPDATE ${table} SET ${column} = replace(replace(${column}, ?, '-'), ?, '-')
            WHERE instr(${column}, ?) > 0 OR instr(${column}, ?) > 0`)
            .run(longDash, mediumDash, longDash, mediumDash);
    }
}

function json(res, status, data, headers = {}) {
    const body = JSON.stringify(data);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        ...headers
    });
    res.end(body);
}

function html(res, status, body) {
    res.writeHead(status, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    res.end(body);
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let data = '';
        let size = 0;
        req.on('data', chunk => {
            size += chunk.length;
            if (size > MAX_JSON_BYTES) {
                reject(Object.assign(new Error('Размер запроса слишком большой.'), { status: 413 }));
                req.destroy();
                return;
            }
            data += chunk;
        });
        req.on('end', () => {
            if (!data) return resolve({});
            try {
                resolve(JSON.parse(data));
            } catch {
                reject(Object.assign(new Error('Некорректный JSON в запросе.'), { status: 400 }));
            }
        });
        req.on('error', reject);
    });
}

function parseCookies(header = '') {
    const cookies = {};
    for (const part of header.split(';')) {
        const index = part.indexOf('=');
        if (index < 0) continue;
        const key = part.slice(0, index).trim();
        const value = part.slice(index + 1).trim();
        try { cookies[key] = decodeURIComponent(value); } catch { cookies[key] = value; }
    }
    return cookies;
}

function cookieOptions(req, maxAge) {
    const secure = process.env.NODE_ENV === 'production' || Boolean(req.socket.encrypted);
    return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function createSession(req, res, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
    db.prepare('INSERT INTO sessions(token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
        .run(tokenHash, userId, expiresAt, nowIso());
    res.setHeader('Set-Cookie', `pin_session=${encodeURIComponent(token)}; ${cookieOptions(req, SESSION_TTL_SECONDS)}`);
}

function destroySession(req, res) {
    const token = parseCookies(req.headers.cookie || '').pin_session;
    if (token) {
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.setHeader('Set-Cookie', `pin_session=; ${cookieOptions(req, 0)}`);
}

function currentUser(req) {
    const token = parseCookies(req.headers.cookie || '').pin_session;
    if (!token) return null;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const session = db.prepare(`SELECT s.id AS session_id, u.id, u.username, u.email, u.display_name,
        u.role, u.team_id, u.active, u.created_at, u.last_login,
        t.name AS team_name, t.project_role, t.group_name, t.photo
        FROM sessions s JOIN users u ON u.id = s.user_id
        LEFT JOIN team_members t ON t.id = u.team_id
        WHERE s.token_hash = ? AND s.expires_at > ?`).get(tokenHash, nowIso());
    if (!session || !session.active) return null;
    return session;
}

function publicUser(user) {
    if (!user) return null;
    return {
        id: user.id,
        username: user.username,
        email: user.email,
        displayName: user.display_name,
        role: user.role,
        roleLabel: ({ admin: 'Администратор', member: 'Участник команды', user: 'Пользователь' })[user.role],
        teamId: user.team_id,
        teamName: user.team_name,
        projectRole: user.project_role,
        groupName: user.group_name,
        photo: user.photo,
        createdAt: user.created_at,
        lastLogin: user.last_login
    };
}

function requireAuth(req, res) {
    const user = currentUser(req);
    if (!user) {
        json(res, 401, { error: 'AUTH_REQUIRED', message: 'Для выполнения действия необходимо войти в аккаунт.' });
        return null;
    }
    return user;
}

function requireAdmin(req, res) {
    const user = requireAuth(req, res);
    if (!user) return null;
    if (user.role !== 'admin') {
        json(res, 403, { error: 'FORBIDDEN', message: 'Недостаточно прав. Это действие доступно только администратору.' });
        return null;
    }
    return user;
}

function requireProjectMember(req, res) {
    const user = requireAuth(req, res);
    if (!user) return null;
    if (user.role !== 'admin' && user.role !== 'member') {
        json(res, 403, { error: 'FORBIDDEN', message: 'Добавлять материалы могут только участники команды.' });
        return null;
    }
    return user;
}

function cleanText(value, maxLength = 5000) {
    if (typeof value !== 'string') return '';
    return value.trim().slice(0, maxLength);
}

function validUsername(value) {
    return /^[a-zA-Z0-9._-]{3,24}$/.test(value);
}

function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function dateSortFromText(value) {
    const match = String(value).match(/(\d{2})\.(\d{2})\.(\d{4})/g);
    if (!match || match.length === 0) return new Date().toISOString().slice(0, 10);
    const last = match[match.length - 1].split('.');
    return `${last[2]}-${last[1]}-${last[0]}`;
}

function mapPost(row) {
    return { id: row.id, date: row.date_text, role: row.role, title: row.title, authors: row.authors, text: row.body, createdAt: row.created_at };
}
function mapModule(row) {
    let features = [];
    try { features = JSON.parse(row.features_json); } catch { features = []; }
    return { id: row.id, number: row.number, title: row.title, status: row.status, statusKey: row.status_key, description: row.description, features, updatedAt: row.updated_at };
}

const mimeTypes = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

function serveStatic(req, res, pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); } catch { return false; }
    const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const filePath = path.resolve(PUBLIC_DIR, relative);
    if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== path.join(PUBLIC_DIR, 'index.html')) return false;
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
        'Content-Type': mimeTypes[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': ['.html', '.js', '.css'].includes(ext) ? 'no-store' : 'public, max-age=3600'
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
}

function sendError(res, error) {
    const status = error.status || 500;
    json(res, status, { error: status === 500 ? 'SERVER_ERROR' : 'REQUEST_ERROR', message: status === 500 ? 'Внутренняя ошибка сервера.' : error.message });
}

async function handleApi(req, res, url) {
    const pathname = url.pathname;
    const method = req.method;

    if (method === 'GET' && pathname === '/api/health') {
        return json(res, 200, { status: 'ok', service: 'PiN API', timestamp: nowIso(), database: 'SQLite' });
    }

    if (method === 'GET' && pathname === '/api/session') {
        const user = currentUser(req);
        return json(res, 200, { authenticated: Boolean(user), user: publicUser(user) });
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readBody(req);
        const username = cleanText(body.login, 100).toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';
        if (!username || !password) return json(res, 400, { error: 'FIELDS_REQUIRED', message: 'Заполните логин и пароль.' });
        const user = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE').get(username, username);
        if (!user) return json(res, 404, { error: 'USER_NOT_FOUND', message: 'Пользователь с таким логином или электронной почтой не найден.' });
        if (!user.active) return json(res, 403, { error: 'ACCOUNT_DISABLED', message: 'Эта учётная запись отключена. Обратитесь к администратору.' });
        if (!verifyPassword(password, user.password_salt, user.password_hash)) {
            return json(res, 401, { error: 'INVALID_PASSWORD', message: 'Неверный пароль. Проверьте раскладку клавиатуры и повторите попытку.' });
        }
        db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(nowIso(), user.id);
        db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso());
        createSession(req, res, user.id);
        const freshUser = currentUser({ headers: { cookie: `pin_session=${parseCookies(res.getHeader('Set-Cookie').split(';')[0]).pin_session}` } });
        return json(res, 200, { message: 'Вход выполнен.', user: publicUser(freshUser) });
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
        destroySession(req, res);
        return json(res, 200, { message: 'Вы вышли из аккаунта.' });
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
        const body = await readBody(req);
        const displayName = cleanText(body.displayName, 100);
        const username = cleanText(body.username, 24).toLowerCase();
        const email = cleanText(body.email, 150).toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';
        const passwordRepeat = typeof body.passwordRepeat === 'string' ? body.passwordRepeat : '';
        if (!displayName || !username || !email || !password || !passwordRepeat) {
            return json(res, 400, { error: 'FIELDS_REQUIRED', message: 'Заполните все поля регистрации.' });
        }
        if (!validUsername(username)) return json(res, 400, { error: 'INVALID_USERNAME', message: 'Логин должен содержать от 3 до 24 символов: латинские буквы, цифры, точку, дефис или подчёркивание.' });
        if (!validEmail(email)) return json(res, 400, { error: 'INVALID_EMAIL', message: 'Укажите корректный адрес электронной почты.' });
        if (password.length < 8) return json(res, 400, { error: 'WEAK_PASSWORD', message: 'Пароль должен содержать не менее 8 символов.' });
        if (password !== passwordRepeat) return json(res, 400, { error: 'PASSWORD_MISMATCH', message: 'Пароли не совпадают.' });
        const duplicate = db.prepare('SELECT username, email FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE').get(username, email);
        if (duplicate) {
            const field = duplicate.username.toLowerCase() === username ? 'логин' : 'электронная почта';
            return json(res, 409, { error: 'ACCOUNT_EXISTS', message: `Аккаунт с таким значением (${field}) уже существует.` });
        }
        const credentials = hashPassword(password);
        const result = db.prepare(`INSERT INTO users(username, email, display_name, password_salt, password_hash, role, created_at)
            VALUES (?, ?, ?, ?, ?, 'user', ?)`).run(username, email, displayName, credentials.salt, credentials.hash, nowIso());
        createSession(req, res, Number(result.lastInsertRowid));
        const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
        return json(res, 201, { message: 'Регистрация завершена. Добро пожаловать!', user: publicUser(fresh) });
    }

    if (method === 'PATCH' && pathname === '/api/auth/password') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        const oldPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        const repeat = typeof body.passwordRepeat === 'string' ? body.passwordRepeat : '';
        const record = db.prepare('SELECT password_salt, password_hash FROM users WHERE id = ?').get(user.id);
        if (!verifyPassword(oldPassword, record.password_salt, record.password_hash)) return json(res, 401, { error: 'INVALID_CURRENT_PASSWORD', message: 'Текущий пароль введён неверно.' });
        if (newPassword.length < 8) return json(res, 400, { error: 'WEAK_PASSWORD', message: 'Новый пароль должен содержать не менее 8 символов.' });
        if (newPassword !== repeat) return json(res, 400, { error: 'PASSWORD_MISMATCH', message: 'Новые пароли не совпадают.' });
        const credentials = hashPassword(newPassword);
        db.prepare('UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?').run(credentials.salt, credentials.hash, user.id);
        return json(res, 200, { message: 'Пароль успешно изменён.' });
    }

    if (method === 'PATCH' && pathname === '/api/auth/profile') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        const displayName = cleanText(body.displayName, 100);
        if (displayName.length < 2) return json(res, 400, { error: 'INVALID_NAME', message: 'Имя должно содержать не менее двух символов.' });
        db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, user.id);
        const updated = currentUser(req);
        return json(res, 200, { message: 'Профиль обновлён.', user: publicUser(updated) });
    }

    if (method === 'GET' && pathname === '/api/team') {
        const rows = db.prepare(`SELECT t.*, u.username AS account_username
            FROM team_members t LEFT JOIN users u ON u.team_id = t.id
            ORDER BY t.id`).all();
        return json(res, 200, { team: rows.map(row => ({
            id: row.id, name: row.name, role: row.project_role, group: row.group_name,
            photo: row.photo ? `/images/team/${row.photo}` : null,
            description: row.description, hasAccount: Boolean(row.account_username)
        })) });
    }

    if (method === 'GET' && pathname === '/api/blog') {
        const rows = db.prepare('SELECT * FROM blog_posts ORDER BY date_sort DESC, id DESC').all();
        return json(res, 200, { posts: rows.map(mapPost) });
    }

    if (method === 'POST' && pathname === '/api/blog') {
        const author = requireProjectMember(req, res);
        if (!author) return;
        const body = await readBody(req);
        const date = cleanText(body.date, 80);
        const title = cleanText(body.title, 180);
        const text = cleanText(body.text, 5000);
        if (![date, title, text].every(Boolean)) return json(res, 400, { error: 'FIELDS_REQUIRED', message: 'Заполните дату, заголовок и описание записи.' });
        const role = author.project_role || (author.role === 'admin' ? 'Администратор' : 'Участник команды');
        const authors = author.display_name;
        const result = db.prepare(`INSERT INTO blog_posts(date_text, date_sort, role, title, authors, body, created_at, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(date, dateSortFromText(date), role, title, authors, text, nowIso(), author.id);
        const post = db.prepare('SELECT * FROM blog_posts WHERE id = ?').get(Number(result.lastInsertRowid));
        return json(res, 201, { message: 'Запись добавлена.', post: mapPost(post) });
    }

    const blogMatch = pathname.match(/^\/api\/blog\/(\d+)$/);
    if (blogMatch && method === 'PUT') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const body = await readBody(req);
        const id = Number(blogMatch[1]);
        const date = cleanText(body.date, 80), role = cleanText(body.role, 100), title = cleanText(body.title, 180);
        const authors = cleanText(body.authors, 200), text = cleanText(body.text, 5000);
        if (![date, role, title, authors, text].every(Boolean)) return json(res, 400, { error: 'FIELDS_REQUIRED', message: 'Заполните все поля записи блога.' });
        const result = db.prepare(`UPDATE blog_posts SET date_text=?, date_sort=?, role=?, title=?, authors=?, body=? WHERE id=?`)
            .run(date, dateSortFromText(date), role, title, authors, text, id);
        if (!result.changes) return json(res, 404, { error: 'NOT_FOUND', message: 'Запись не найдена.' });
        return json(res, 200, { message: 'Запись обновлена.', post: mapPost(db.prepare('SELECT * FROM blog_posts WHERE id=?').get(id)) });
    }
    if (blogMatch && method === 'DELETE') {
        if (!requireAdmin(req, res)) return;
        const result = db.prepare('DELETE FROM blog_posts WHERE id = ?').run(Number(blogMatch[1]));
        if (!result.changes) return json(res, 404, { error: 'NOT_FOUND', message: 'Запись не найдена.' });
        return json(res, 200, { message: 'Запись удалена.' });
    }

    if (method === 'GET' && pathname === '/api/modules') {
        const rows = db.prepare('SELECT * FROM modules ORDER BY id').all();
        return json(res, 200, { modules: rows.map(mapModule) });
    }

    if (method === 'POST' && pathname === '/api/modules') {
        const author = requireProjectMember(req, res);
        if (!author) return;
        const body = await readBody(req);
        const title = cleanText(body.title, 180);
        const description = cleanText(body.description, 1000);
        const status = cleanText(body.status, 50);
        const features = Array.isArray(body.features) ? body.features.map(v => cleanText(v, 250)).filter(Boolean).slice(0, 12) : [];
        if (!title || !description || !status || features.length === 0) return json(res, 400, { error: 'FIELDS_REQUIRED', message: 'Заполните название, описание, статус и список функций.' });
        const nextNumber = db.prepare('SELECT COUNT(*) AS count FROM modules').get().count + 1;
        const key = status.toLowerCase().includes('реализ') ? 'done' : status.toLowerCase().includes('проект') || status.toLowerCase().includes('заплан') ? 'planned' : 'progress';
        const result = db.prepare(`INSERT INTO modules(number, title, status, status_key, description, features_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`).run(`Модуль ${String(nextNumber).padStart(2, '0')}`, title, status, key, description, JSON.stringify(features), nowIso());
        return json(res, 201, { message: 'Модуль добавлен.', module: mapModule(db.prepare('SELECT * FROM modules WHERE id=?').get(Number(result.lastInsertRowid))) });
    }

    const moduleMatch = pathname.match(/^\/api\/modules\/(\d+)$/);
    if (moduleMatch && method === 'PUT') {
        if (!requireAdmin(req, res)) return;
        const body = await readBody(req);
        const id = Number(moduleMatch[1]);
        const title = cleanText(body.title, 180), description = cleanText(body.description, 1000), status = cleanText(body.status, 50);
        const features = Array.isArray(body.features) ? body.features.map(v => cleanText(v, 250)).filter(Boolean).slice(0, 12) : [];
        if (!title || !description || !status || !features.length) return json(res, 400, { error: 'FIELDS_REQUIRED', message: 'Заполните все поля модуля.' });
        const key = status.toLowerCase().includes('реализ') ? 'done' : status.toLowerCase().includes('проект') || status.toLowerCase().includes('заплан') ? 'planned' : 'progress';
        const result = db.prepare('UPDATE modules SET title=?, description=?, status=?, status_key=?, features_json=?, updated_at=? WHERE id=?')
            .run(title, description, status, key, JSON.stringify(features), nowIso(), id);
        if (!result.changes) return json(res, 404, { error: 'NOT_FOUND', message: 'Модуль не найден.' });
        return json(res, 200, { message: 'Модуль обновлён.', module: mapModule(db.prepare('SELECT * FROM modules WHERE id=?').get(id)) });
    }
    if (moduleMatch && method === 'DELETE') {
        if (!requireAdmin(req, res)) return;
        const result = db.prepare('DELETE FROM modules WHERE id=?').run(Number(moduleMatch[1]));
        if (!result.changes) return json(res, 404, { error: 'NOT_FOUND', message: 'Модуль не найден.' });
        return json(res, 200, { message: 'Модуль удалён.' });
    }

    if (method === 'GET' && pathname === '/api/stats') {
        const users = db.prepare('SELECT COUNT(*) AS count FROM users WHERE active=1').get().count;
        const team = db.prepare('SELECT COUNT(*) AS count FROM team_members').get().count;
        const posts = db.prepare('SELECT COUNT(*) AS count FROM blog_posts').get().count;
        const modules = db.prepare('SELECT COUNT(*) AS count FROM modules').get().count;
        const screenshots = db.prepare('SELECT COUNT(*) AS count FROM screenshots').get().count;
        return json(res, 200, { users, team, posts, modules, screenshots, updatedAt: nowIso() });
    }

    if (method === 'GET' && pathname === '/api/admin/analytics') {
        if (!requireAdmin(req, res)) return;
        const roles = db.prepare(`SELECT role, COUNT(*) AS count FROM users WHERE active=1 GROUP BY role`).all();
        const registrations = db.prepare(`SELECT substr(created_at, 1, 7) AS month, COUNT(*) AS count
            FROM users GROUP BY substr(created_at, 1, 7) ORDER BY month`).all();
        const lastLogins = db.prepare(`SELECT COUNT(*) AS count FROM users WHERE last_login >= ?`)
            .get(new Date(Date.now() - 7 * 86400000).toISOString()).count;
        const inactive = db.prepare('SELECT COUNT(*) AS count FROM users WHERE active=0').get().count;
        return json(res, 200, { roles, registrations, lastWeekLogins: lastLogins, inactiveAccounts: inactive });
    }

    if (method === 'GET' && pathname === '/api/admin/users') {
        if (!requireAdmin(req, res)) return;
        const rows = db.prepare(`SELECT u.id, u.username, u.email, u.display_name, u.role, u.active, u.created_at, u.last_login,
            t.name AS team_name, t.project_role, t.group_name
            FROM users u LEFT JOIN team_members t ON t.id=u.team_id ORDER BY u.id`).all();
        return json(res, 200, { users: rows.map(row => ({
            id: row.id, username: row.username, email: row.email, displayName: row.display_name,
            role: row.role, roleLabel: ({admin:'Администратор', member:'Участник команды', user:'Пользователь'})[row.role],
            active: Boolean(row.active), createdAt: row.created_at, lastLogin: row.last_login,
            teamName: row.team_name, projectRole: row.project_role, groupName: row.group_name
        })) });
    }

    if (method === 'POST' && pathname === '/api/admin/users') {
        if (!requireAdmin(req, res)) return;
        const body = await readBody(req);
        const displayName = cleanText(body.displayName, 100), username = cleanText(body.username, 24).toLowerCase();
        const email = cleanText(body.email, 150).toLowerCase(), password = typeof body.password === 'string' ? body.password : '';
        const role = body.role === 'member' ? 'member' : 'user';
        const teamId = role === 'member' ? Number(body.teamId) : null;
        if (!displayName || !username || !email || !password) return json(res, 400, { error: 'FIELDS_REQUIRED', message: 'Заполните имя, логин, почту и пароль.' });
        if (!validUsername(username)) return json(res, 400, { error: 'INVALID_USERNAME', message: 'Логин должен содержать 3-24 допустимых символа.' });
        if (!validEmail(email)) return json(res, 400, { error: 'INVALID_EMAIL', message: 'Укажите корректную электронную почту.' });
        if (password.length < 8) return json(res, 400, { error: 'WEAK_PASSWORD', message: 'Пароль должен содержать не менее 8 символов.' });
        if (db.prepare('SELECT id FROM users WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE').get(username, email)) return json(res, 409, { error: 'ACCOUNT_EXISTS', message: 'Логин или электронная почта уже используются.' });
        if (role === 'member') {
            if (!teamId || !db.prepare('SELECT id FROM team_members WHERE id=?').get(teamId)) return json(res, 400, { error: 'TEAM_REQUIRED', message: 'Выберите участника команды.' });
            if (db.prepare('SELECT id FROM users WHERE team_id=?').get(teamId)) return json(res, 409, { error: 'TEAM_ACCOUNT_EXISTS', message: 'Для этого участника уже создан аккаунт.' });
        }
        const credentials = hashPassword(password);
        const result = db.prepare(`INSERT INTO users(username,email,display_name,password_salt,password_hash,role,team_id,created_at)
            VALUES(?,?,?,?,?,?,?,?)`).run(username,email,displayName,credentials.salt,credentials.hash,role,teamId,nowIso());
        return json(res, 201, { message: 'Учётная запись создана.', id: Number(result.lastInsertRowid) });
    }

    const userMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/(role|password|active)$/);
    if (userMatch && method === 'PATCH') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const id = Number(userMatch[1]);
        if (id === admin.id) return json(res, 400, { error: 'SELF_CHANGE_BLOCKED', message: 'Нельзя изменить собственную административную роль через этот раздел.' });
        const body = await readBody(req);
        const target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
        if (!target) return json(res, 404, { error: 'NOT_FOUND', message: 'Пользователь не найден.' });
        if (userMatch[2] === 'role') {
            const role = body.role === 'member' ? 'member' : body.role === 'user' ? 'user' : null;
            if (!role) return json(res, 400, { error: 'INVALID_ROLE', message: 'Можно назначить роль пользователя или участника команды.' });
            let teamId = null;
            if (role === 'member') {
                teamId = Number(body.teamId);
                if (!teamId || !db.prepare('SELECT id FROM team_members WHERE id=?').get(teamId)) return json(res, 400, { error: 'TEAM_REQUIRED', message: 'Выберите участника команды.' });
                const duplicate = db.prepare('SELECT id FROM users WHERE team_id=? AND id<>?').get(teamId, id);
                if (duplicate) return json(res, 409, { error: 'TEAM_ACCOUNT_EXISTS', message: 'Для этого участника уже существует аккаунт.' });
            }
            db.prepare('UPDATE users SET role=?, team_id=? WHERE id=?').run(role, teamId, id);
            return json(res, 200, { message: 'Роль пользователя обновлена.' });
        }
        if (userMatch[2] === 'password') {
            const password = typeof body.password === 'string' ? body.password : '';
            if (password.length < 8) return json(res, 400, { error: 'WEAK_PASSWORD', message: 'Временный пароль должен содержать не менее 8 символов.' });
            const credentials = hashPassword(password);
            db.prepare('UPDATE users SET password_salt=?, password_hash=? WHERE id=?').run(credentials.salt, credentials.hash, id);
            db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
            return json(res, 200, { message: 'Пароль изменён. Пользователь должен войти заново.' });
        }
        if (userMatch[2] === 'active') {
            const active = body.active === true ? 1 : 0;
            if (target.role === 'admin') return json(res, 400, { error: 'ADMIN_PROTECTED', message: 'Нельзя отключить административную учётную запись.' });
            db.prepare('UPDATE users SET active=? WHERE id=?').run(active, id);
            if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
            return json(res, 200, { message: active ? 'Учётная запись включена.' : 'Учётная запись отключена.' });
        }
    }

    if (method === 'GET' && pathname === '/api/screenshots') {
        const rows = db.prepare('SELECT * FROM screenshots ORDER BY id DESC').all();
        return json(res, 200, { screenshots: rows.map(row => ({
            id: row.id, title: row.title, caption: row.caption,
            image: `/images/screenshots/${row.filename}`, createdAt: row.created_at
        })) });
    }

    if (method === 'POST' && pathname === '/api/screenshots') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const body = await readBody(req);
        const title = cleanText(body.title, 120), caption = cleanText(body.caption, 500);
        const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
        const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
        if (!title || !caption || !match) return json(res, 400, { error: 'INVALID_IMAGE', message: 'Добавьте изображение PNG, JPG или WebP, заголовок и подпись.' });
        const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
        const binary = Buffer.from(match[2], 'base64');
        if (!binary.length || binary.length > 5 * 1024 * 1024) return json(res, 413, { error: 'IMAGE_TOO_LARGE', message: 'Размер изображения не должен превышать 5 МБ.' });
        const filename = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${extension}`;
        fs.writeFileSync(path.join(UPLOAD_DIR, filename), binary, { flag: 'wx' });
        const result = db.prepare('INSERT INTO screenshots(title,caption,filename,created_at,created_by) VALUES(?,?,?,?,?)')
            .run(title, caption, filename, nowIso(), admin.id);
        return json(res, 201, { message: 'Скриншот добавлен.', screenshot: { id: Number(result.lastInsertRowid), title, caption, image: `/images/screenshots/${filename}` } });
    }

    const screenshotMatch = pathname.match(/^\/api\/screenshots\/(\d+)$/);
    if (screenshotMatch && method === 'DELETE') {
        if (!requireAdmin(req, res)) return;
        const id = Number(screenshotMatch[1]);
        const row = db.prepare('SELECT filename FROM screenshots WHERE id=?').get(id);
        if (!row) return json(res, 404, { error: 'NOT_FOUND', message: 'Скриншот не найден.' });
        db.prepare('DELETE FROM screenshots WHERE id=?').run(id);
        const imagePath = path.join(UPLOAD_DIR, path.basename(row.filename));
        if (fs.existsSync(imagePath)) fs.unlinkSync(imagePath);
        return json(res, 200, { message: 'Скриншот удалён.' });
    }

    return json(res, 404, { error: 'API_NOT_FOUND', message: 'Метод API не найден.' });
}

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
        if (url.pathname.startsWith('/api/')) {
            await handleApi(req, res, url);
            return;
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            html(res, 405, '<!doctype html><html lang="ru"><meta charset="utf-8"><title>405</title><body><h1>Метод не поддерживается</h1></body></html>');
            return;
        }
        if (url.pathname === '/404' || url.pathname === '/404.html') {
            const body = fs.readFileSync(path.join(PUBLIC_DIR, '404.html'), 'utf8');
            html(res, 404, body);
            return;
        }
        if (serveStatic(req, res, url.pathname)) return;
        const body = fs.readFileSync(path.join(PUBLIC_DIR, '404.html'), 'utf8');
        html(res, 404, body);
    } catch (error) {
        console.error(`[${new Date().toISOString()}]`, error);
        if (!res.headersSent) sendError(res, error);
        else res.destroy();
    }
});

server.listen(PORT, HOST, () => {
    console.log(`PiN запущен: http://${HOST}:${PORT}`);
    console.log(`База данных: ${DB_PATH}`);
    console.log('Для тестовых логинов и паролей откройте DEMO_ACCOUNTS.txt.');
});

function shutdown() {
    console.log('\nОстановка PiN...');
    try { db.close(); } catch {}
    server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
