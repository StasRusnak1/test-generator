/**
 * stopwords-uk@1 — дослівна копія stopwords-iso/stopwords-uk (файл stopwords-uk.txt).
 * Не редагувати: будь-яка зміна списку — це нова версія (stopwords-uk@2).
 *
 * Джерело: https://github.com/stopwords-iso/stopwords-uk
 * Коміт:   83b24b92ff9f8af0bbad349522c783f9d5a28b88 (2020-03-05)
 * Файл:    https://raw.githubusercontent.com/stopwords-iso/stopwords-uk/83b24b92ff9f8af0bbad349522c783f9d5a28b88/stopwords-uk.txt
 * SHA-256 оригінального файлу: ec9a0dd3cef310c808f44bbb6107f8b439ddf8a45c9eb9712256b5573dcc215f
 *   (UTF-8, слова розділені "
", без завершального переносу рядка — тобто words.join("
"))
 * Ліцензія: MIT, Copyright (c) 2016 Gene Diaz
 *
 * Нормалізація (NFC, нижній регістр uk, апострофи) застосовується лише під час використання.
 */
export const STOPWORDS_UK_V1_ID = "stopwords-uk@1";

export const STOPWORDS_UK_V1_SOURCE = {
  repository: "https://github.com/stopwords-iso/stopwords-uk",
  commit: "83b24b92ff9f8af0bbad349522c783f9d5a28b88",
  file: "stopwords-uk.txt",
  sha256: "ec9a0dd3cef310c808f44bbb6107f8b439ddf8a45c9eb9712256b5573dcc215f",
  license: "MIT",
} as const;

/** Слова в порядку оригінального файлу (73 шт.) */
export const STOPWORDS_UK_V1: readonly string[] = [
  "авжеж",
  "адже",
  "але",
  "б",
  "без",
  "був",
  "була",
  "були",
  "було",
  "бути",
  "більш",
  "вам",
  "вас",
  "весь",
  "вздовж",
  "ви",
  "вниз",
  "внизу",
  "вона",
  "вони",
  "воно",
  "все",
  "всередині",
  "всіх",
  "від",
  "він",
  "да",
  "давай",
  "давати",
  "де",
  "дещо",
  "для",
  "до",
  "з",
  "завжди",
  "замість",
  "й",
  "коли",
  "ледве",
  "майже",
  "ми",
  "навколо",
  "навіть",
  "нам",
  "от",
  "отже",
  "отож",
  "поза",
  "про",
  "під",
  "та",
  "так",
  "такий",
  "також",
  "те",
  "ти",
  "тобто",
  "тож",
  "тощо",
  "хоча",
  "це",
  "цей",
  "чи",
  "чого",
  "що",
  "як",
  "який",
  "якої",
  "є",
  "із",
  "інших",
  "їх",
  "її",
];
