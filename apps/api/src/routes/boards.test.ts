
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {eq, inArray} from 'drizzle-orm';
import { buildApp } from "../app.js";
import { memberships, users, workspaces } from "../db/schema.js";
import { db } from "../db/client.js";


type TestUser = {id: string; cookies:{relay_session: string}};
type Column = {id:string; name:string};
type Card = { id: string; columnId: string; title: string; position: string; version: number };


let app: Awaited<ReturnType<typeof buildApp>>;
let owner: TestUser;
let viewer: TestUser;
let outsider: TestUser;
let workspaceId: string;
let boardId: string;
let todo: Column;
let done: Column;
let otherBoardColumnId: string;
const createdUserIds: string[] = [];

async function signUp(label: string): Promise<TestUser> {
    const res = await app.inject({
        method: 'POST',
        url: '/api/auth/signup',
        payload: {email: `${label}-${crypto.randomUUID()}@example.com`, name:label, password: 'correct horse battery staple'},
    });
    const user = {id: res.json().user.id, cookies: {relay_session: res.cookies.find((c) => c.name === 'relay_session')!.value}};
    createdUserIds.push(user.id);
    return user;
}

async function createBoard(name: string) {
    const res = await app.inject({method: 'POST', url:`/api/workspaces/${workspaceId}/boards`, cookies: owner.cookies, payload:{name}});
    return res.json().board.id as string;
}

async function getBoard(user: TestUser, id = boardId) {
  return app.inject({ method: 'GET', url: `/api/boards/${id}`, cookies: user.cookies });
}

async function addCard(user: TestUser, columnId: string, title: string) {
  return app.inject({ method: 'POST', url: `/api/boards/${boardId}/cards`, cookies: user.cookies, payload: { columnId, title } });
}

async function moveCard(user: TestUser, cardId: string, columnId: string, position: string) {
  return app.inject({ method: 'PATCH', url: `/api/cards/${cardId}/move`, cookies: user.cookies, payload: { columnId, position } });
}

beforeAll(async () => {
    app = await buildApp({ sessionSecret:'qwertyuiopazsdfghjklzxcvbnmqwerty'})
    owner = await signUp('owner');
    viewer = await signUp('viewer');
    outsider = await signUp('outsider');

    const res = await app.inject({ method: 'POST',url: '/api/workspaces', cookies: owner.cookies, payload: {name: 'Board Tests'}});
    workspaceId = res.json().workspace.id;
    await db.insert(memberships).values({workspaceId, userId: viewer.id, role: 'viewer'});

    boardId = await createBoard('Roadmap');
    const columns: Column[] = (await getBoard(owner)).json().columns;
    todo = columns[0]!;
    done = columns[2]!;

    const otherBoardId = await createBoard('Other');
    otherBoardColumnId = (await getBoard(owner, otherBoardId)).json().columns[0].id;


});

afterAll(async() => {
    if(workspaceId) await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    if(createdUserIds.length) await db.delete(users).where(inArray(users.id, createdUserIds));
    await app.close()
    await db.$client.end();

});

describe('reading a board', () => {
    it('gives a viewer the board, it columns in order, and their role', async() => {
        const res = await getBoard(viewer);
        expect(res.statusCode).toBe(200);
        expect(res.json().board.name).toBe('Roadmap');
        expect(res.json().role).toBe('viewer');
        expect(res.json().columns.map((c:Column) => c.name)).toEqual(['To do', 'In progress', 'Done']);
    });

    it('gives outsider 404', async() => {
        const res = await getBoard(outsider);
        expect(res.statusCode).toBe(404);
    });

    it('gives 404 for a board that dosent exist', async () => {
        const res = await getBoard(owner, crypto.randomUUID());
        expect(res.statusCode).toBe(404);
    })

});


describe('create card', () => {
    it('add new cards to bottom of the columns', async () => {
        const first = await addCard(owner, todo.id, 'First');
        const second = await addCard(owner, todo.id, 'Second');
        expect(first.statusCode).toBe(201);
        expect(second.statusCode).toBe(201);

        const title = (await getBoard(owner)).json().cards.filter((c:Card) => c.columnId === todo.id).map((c:Card) => c.title);
        expect(title).toEqual(['First', 'Second']);
    });

    it('stop a viewer adding cards with 403', async () => {
        const res = await addCard(viewer, todo.id, 'Sneaky');
        expect(res.statusCode).toBe(403);
    } );

    it('reject column from different board', async() => {
        const res = await addCard(owner, otherBoardColumnId, 'Wrong board');
        expect (res.statusCode).toBe(400);
    });

    it('rejects a blank title', async() => {
        const res = await addCard(owner, todo.id, '');
        expect(res.statusCode).toBe(400);
    });
});

describe('moving cards', () =>{
    let card: Card;

    beforeAll(async() => {
        card = (await addCard(owner, todo.id, 'Mover')).json().card;

    });

    it('moves a card to another column and bumps its version', async() => {
        const res = await moveCard(owner, card.id, done.id, 'a0');
        expect(res.statusCode).toBe(200);
        expect(res.json().card).toMatchObject({columnId: done.id, position: 'a0', version:card.version + 1});
    });

    it('it stops a viewer from moving card with 403 and 404 with outsider', async() => {
        expect((await moveCard(viewer, card.id, todo.id, 'a5')).statusCode).toBe(403);
        expect((await moveCard(outsider, card.id, todo.id, 'a5')).statusCode).toBe(404);
    });

    it('never moves a card onto different board', async () => {
        const res = await moveCard(owner, card.id, otherBoardColumnId, 'a0');
        expect(res.statusCode).toBe(400);
    });

    it('rejects a position that is non fractional-index key', async() => {
        const res = await moveCard(owner, card.id, done.id, 'not a key');
        expect(res.statusCode).toBe(400);
    });

    it('Sorts position by character code, not database rules', async() => {
        const upper = (await addCard(owner, done.id, 'Upper V')).json().card;
        const lower = (await addCard(owner, done.id, 'Lower k')).json().card;
        await moveCard(owner, lower.id, done.id, 'a0k');
        await moveCard(owner, upper.id, done.id, 'a0V');

        const titles = (await getBoard(owner)).json().cards.filter((c: Card) => c.columnId === done.id).map((c: Card) => c.title);
        expect(titles).toEqual(['Mover', 'Upper V', 'Lower k']);
    });
});
