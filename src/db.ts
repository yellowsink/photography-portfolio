import {DatabaseSync, SQLInputValue} from "node:sqlite";
import {CONFIG} from "./config.ts";

const DATABASE_CONN = new DatabaseSync(CONFIG.PORTFOLIO_DB);

// init database
DATABASE_CONN.exec(`
	PRAGMA foreign_keys = TRUE;

	CREATE TABLE IF NOT EXISTS rolls (
		id        INTEGER PRIMARY KEY AUTOINCREMENT,
		name      TEXT,
		desc      TEXT,
		dateadded TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
	) STRICT;

	CREATE TABLE IF NOT EXISTS photos (
		id         INTEGER PRIMARY KEY AUTOINCREMENT,
		roll       INTEGER NOT NULL REFERENCES rolls (id) ON DELETE CASCADE,
		filename   TEXT NOT NULL,
		mime       TEXT DEFAULT 'image/webp',
		datetaken  TEXT,
		dateadded  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
		name       TEXT,
		desc       TEXT,
		is_fave    INTEGER NOT NULL DEFAULT FALSE,
		-- metadata overrides for film and vintage lenses and stuff
		film_stock TEXT,
		overrides  TEXT NOT NULL DEFAULT '{}', -- json, same format as exif
		-- yeah, I'm using comma separated inline strings. fight me.
		categories TEXT NOT NULL DEFAULT '',
		exif       TEXT NOT NULL DEFAULT '{}' -- json
	) STRICT;

	CREATE TABLE IF NOT EXISTS featured_categories (
		category TEXT NOT NULL PRIMARY KEY,
		feature  INTEGER REFERENCES photos (id) ON DELETE SET NULL
	) STRICT, WITHOUT ROWID;
`);

export const getRolls = () =>
  DATABASE_CONN.prepare(`SELECT * FROM rolls`).all();

export const getRollPhotos = (rollId: number) =>
  DATABASE_CONN.prepare(`SELECT * FROM photos WHERE roll = ?`).all(rollId);

export const getPhotosByCategory = (category: string) =>
  DATABASE_CONN.prepare(`SELECT * FROM photos WHERE categories LIKE ?`)
    .all(`%${category}%`)
    .filter((photo) =>
      (photo.categories as string)?.split?.(",").includes(category)
    );

export const getFavouritedPhotos = () =>
	DATABASE_CONN.prepare(`SELECT * FROM photos WHERE is_fave = TRUE`).all();

export const getPhoto = (id: number) =>
  DATABASE_CONN.prepare(`SELECT * FROM photos WHERE id = ?`).get(id);

export const getRoll = (id: number) =>
  DATABASE_CONN.prepare(`SELECT * FROM rolls WHERE id = ?`).get(id);

export const getFeaturedCategories = () =>
  DATABASE_CONN.prepare(`SELECT * FROM featured_categories`).all();

export const upsertFeaturedCategory = (name: string, feature?: number) =>
  DATABASE_CONN.prepare(
    `INSERT OR REPLACE INTO featured_categories (category, feature) VALUES (?, ?) RETURNING *`,
  ).get(name, feature ?? null);

export const removeFeaturedCategory = (name: string) =>
  DATABASE_CONN.prepare(
    `DELETE FROM featured_categories WHERE category = ? RETURNING *`,
  ).get(name);

export const addRoll = (name: string) =>
  DATABASE_CONN.prepare(`INSERT INTO rolls (name) VALUES (?) RETURNING *`).get(
    name,
  );

export const addPhoto = (
  roll: number,
  filename: string,
  taken: string,
  categories: string[] = [],
  mime?: string,
  name?: string,
  desc?: string,
  is_fave = false,
  film_stock?: string,
  overrides: object = {},
  exif: object = {},
) =>
  DATABASE_CONN.prepare(
    `INSERT INTO photos (roll, filename, datetaken, name, desc, is_fave, film_stock, overrides, categories, exif, mime) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
  ).get(
    roll,
    filename,
    taken,
    name ?? null,
    desc ?? null,
    +is_fave,
    film_stock ?? null,
    JSON.stringify(overrides),
    categories.join(","),
    JSON.stringify(exif),
	  mime ?? null
  );

export const deletePhoto = (id: number) =>
  DATABASE_CONN.prepare(`DELETE FROM photos WHERE id = ? RETURNING *`).get(id);

export function deleteRoll(id: number) {
  // useful to return these so the caller can delete files
  const photos = getRollPhotos(id);

  const roll = DATABASE_CONN.prepare(
    `DELETE FROM rolls WHERE id = ? RETURNING *`,
  ).get(id);

  return { roll, photos };
}

export function modifyRoll(
  id: number,
  name: string | undefined | null,
  dateadded: string | undefined,
  desc: string | undefined | null,
) {
  const columns: string[] = [];
  const params: SQLInputValue[] = [];

  if (name !== undefined) {
    columns.push("name");
    params.push(name);
  }

	if (desc !== undefined) {
		columns.push("desc");
		params.push(desc);
	}

  if (dateadded !== undefined) {
    columns.push("dateadded");
    params.push(dateadded);
  }

  if (columns.length === 0) return;

  return DATABASE_CONN.prepare(
    `UPDATE rolls
                                SET ${columns.map((c) => c + " = ?").join(",")}
                                WHERE id = ? RETURNING *`,
  ).get(...params, id);
}

export function modifyPhoto(
  id: number,
  taken: string | null | undefined,
  categories: string[] | undefined,
  name: string | undefined | null,
  desc: string | undefined | null,
  is_fave: boolean | undefined,
  film_stock: string | undefined | null,
  overrides: object | undefined,
) {
  const columns: string[] = [];
  const params: SQLInputValue[] = [];

  if (taken !== undefined) {
    columns.push("datetaken");
    params.push(taken);
  }

  if (categories !== undefined) {
    columns.push("categories");
    params.push(categories.join(","));
  }

  if (name !== undefined) {
    columns.push("name");
    params.push(name);
  }

  if (desc !== undefined) {
    columns.push("desc");
    params.push(desc);
  }

  if (is_fave !== undefined) {
    columns.push("is_fave");
    params.push(+is_fave);
  }

  if (film_stock !== undefined) {
    columns.push("film_stock");
    params.push(film_stock);
  }

  if (overrides !== undefined) {
    columns.push("overrides");
    params.push(JSON.stringify(overrides));
  }

  if (columns.length === 0) return;

  return DATABASE_CONN.prepare(
    `UPDATE photos
                                SET ${columns.map((c) => c + " = ?").join(",")}
                                WHERE id = ? RETURNING *`,
  ).get(...params, id);
}

// used for film rolls where taken time is useless
export function removeRollTakenTimes(rollId: number) {
	// sure why not, return em to the caller
	return DATABASE_CONN.prepare(
		`UPDATE photos
		 SET datetaken = NULL
		 WHERE roll = ?`
	).all(rollId)
}