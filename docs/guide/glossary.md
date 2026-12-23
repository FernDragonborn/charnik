# The words Charnik uses

For whoever translates Charnik, writes content for it, or adds a string to it. One thing has one name on every
screen: a reader who meets a second name looks for a second thing.

`src/lib/i18n/glossary.test.ts` reads the table below and holds the Ukrainian catalog to it. A string with a
word from the last column fails; `…` after a word means any ending. To change a word, change its row and the
catalog in one commit.

| English | Short | Українською | Скорочено | Не вживаємо |
| --- | --- | --- | --- | --- |
| Armor Class | AC | Клас броні | КБ | КО, КЗ, AC |
| Hit points | HP | Очки здоров’я | ОЗ | ХП, HP, хіти, хітів, хітам, хітах, хітами |
| Hit Die | | Кістка здоров’я | | кістка життя, кістки життя |
| Difficulty Class | DC | Складність кидка | СК | DC, КС |
| Saving throw | save | Рятівний кидок | РК | РЯТ, рят, рятувальн… |
| Challenge Rating | CR | Рівень небезпеки | РН | CR, показник небезпеки |
| Advantage | | Перевага | | |
| Disadvantage | | Перешкода | | завада, завади, заваду, завадою |
| Short rest | | Короткий відпочинок | | |
| Long rest | | Довгий відпочинок | | тривалий відпочин…, тривалого відпочин…, тривалому відпочин… |
| Background | | Передісторія | | бекграунд… |
| Species | | Вид | | раса, раси, расу |
| Feat | | Фіт | | |
| Feature, trait | | Риса | | |
| Spell | | Закляття | | заклинан… |
| Cantrip | | Замовляння | | |
| Weapon mastery | | Опанування зброї | | |
| Proficiency | | Володіння | | |
| Proficiency bonus | | Бонус майстерності | | |
| Edition | | Редакція | | видання |
| Game Master | GM, DM | Ведучий | | майстер, майстра, майстру, майстрові, майстром |
| Character sheet | | Аркуш персонажа | | лист персонажа, листі |
| Compendium | | Довідник | | компендіум… |
| Builder | | Білдер | | конструктор… |
| Pack | | Набір | | пак, паку, пака, паки, паків, пакун…, пакет… |
| Homebrew | | Хоумбрю | | |

A row's own text (`name_uk`, `text_uk` in a content file) is its author's, and no test reads it. The same words
there make a pack read as part of the app.
