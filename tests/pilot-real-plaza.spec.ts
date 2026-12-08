import { test, expect } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import { readFile, writeFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import AxeBuilder from "@axe-core/playwright";
import sharp from 'sharp';
import { confirmTestEmail } from './pilot-email';


test('Plaza prioriza conversaciones y conserva el borrador al cerrar el formulario', async ({browser},info) => {
 const context=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(context,'jerarquia_'+info.project.name);
  const title='Una pregunta para la Plaza '+info.project.name;
  const headers={Origin:'http://127.0.0.1:4190'};
  expect((await context.request.post('/api/plaza/posts',{headers,data:{topic:'cultura',title,body:'¿Qué descubriste esta semana?'}})).status()).toBe(201);
  const page=await context.newPage();
  await page.goto('/#plaza');
  const search=page.getByRole('searchbox',{name:'Buscar conversaciones'});
  const publish=page.getByRole('button',{name:'Publicar',exact:true});
  const app=page.getByRole('region',{name:'Conversaciones',exact:true});
  const post=app.getByRole('article').filter({hasText:title});
  const action=post.getByRole('button',{name:'Leer y responder'});
  await expect(search).toBeInViewport({ratio:1});
  await expect(publish).toBeInViewport({ratio:1});
  await expect(action).toBeInViewport({ratio:1});
  const initialPosition=await action.boundingBox();
  console.info(info.project.name+' initial response action y='+initialPosition?.y+' height='+initialPosition?.height);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const beforeControls=await app.evaluate(feed=>!!(feed.compareDocumentPosition(document.querySelector('.real-plaza-list details')!) & Node.DOCUMENT_POSITION_FOLLOWING));
  expect(beforeControls).toBe(true);
  await expect(page.getByLabel('Título de la conversación')).not.toBeVisible();
  await page.screenshot({path:info.outputPath('plaza-conversaciones.png')});
  await publish.focus(); await page.keyboard.press('Enter');
  const draft=page.getByLabel('Título de la conversación');
  await expect(draft).toBeFocused();
  await draft.fill('Borrador para más tarde');
  await page.getByRole('button',{name:'Cerrar formulario'}).click();
  await expect(publish).toBeFocused();
  await expect(draft).not.toBeVisible();
  await publish.click();
  await expect(draft).toHaveValue('Borrador para más tarde');
  await page.getByRole('button',{name:'Cerrar formulario'}).click();
  await action.click();
  await expect(page.getByRole('heading',{name:title})).toBeFocused();
  await expect(page.getByLabel('Tu respuesta')).toBeVisible();
  await page.goBack();
  await expect(search).toBeVisible();
  await expect(draft).not.toBeVisible();
 } finally {await context.close();}
});

test('filtro de Plaza encuentra conversaciones antiguas y permite cargar más', async ({browser},info) => {
 const context=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(context,`pages_posts_${info.project.name}`); const headers={Origin:'http://127.0.0.1:4190'};
  for(let n=0;n<55;n++) expect((await context.request.post('/api/plaza/posts',{headers,data:{topic:'anime',title:`Anime antiguo ${n}`,body:'Texto'}})).status()).toBe(201);
  const page=await context.newPage(); await page.goto('/#plaza'); await page.getByLabel('Filtrar conversaciones por tema').selectOption('anime');
  await expect(page.getByRole('article').filter({hasText:'Anime antiguo'})).toHaveCount(50);
  await page.getByRole('button',{name:'Cargar más conversaciones'}).click();
  await expect.poll(() => page.getByRole('article').filter({hasText:'Anime antiguo'}).count()).toBeGreaterThan(50);
  const searchInput=page.getByLabel('Buscar conversaciones');
  const panel=page.locator('.real-plaza-panel').filter({has:searchInput});
  const inputBox=await searchInput.boundingBox(); const panelBox=await panel.boundingBox();
  expect(inputBox).not.toBeNull(); expect(panelBox).not.toBeNull();
  expect(inputBox!.width).toBeGreaterThan(panelBox!.width * 0.6);
  await searchInput.focus();
  await panel.screenshot({path: info.outputPath('buscador.png')});
  const searchButtonBox=await page.getByRole('button',{name:'Buscar',exact:true}).boundingBox();
  expect(searchButtonBox).not.toBeNull();
  expect(searchButtonBox!.x >= inputBox!.x + inputBox!.width || searchButtonBox!.y >= inputBox!.y + inputBox!.height).toBeTruthy();
  await searchInput.fill('ANIME ANTIGUO 0');
  await page.getByRole('button',{name:'Buscar',exact:true}).click();
  await expect.poll(() => page.getByRole('article').filter({hasText:'Anime antiguo 0'}).count()).toBeGreaterThan(0);
  await expect(page.getByRole('article').filter({hasText:'Anime antiguo 1'})).toHaveCount(0);
  await page.getByRole('button',{name:'Limpiar búsqueda'}).click();
  await expect(page.getByRole('article').filter({hasText:'Anime antiguo'})).toHaveCount(50);
 } finally {await context.close();}
});

test('Plaza actualiza publicaciones nuevas y conserva el borrador', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`live_list_a_${info.project.name}`);await register(b,`live_list_b_${info.project.name}`);
  const page=await a.newPage();await page.goto('/#plaza');await page.getByLabel('Filtrar conversaciones por tema').selectOption('anime');
  await page.getByRole('button', {name:'Publicar', exact:true}).click();
  await page.getByLabel('Título de la conversación').fill('Un borrador que quiero conservar');
  const headers={Origin:'http://127.0.0.1:4190'};
  expect((await b.request.post('/api/plaza/posts',{headers,data:{topic:'anime',title:`Publicación nueva ${info.project.name}`,body:'Hola'}})).status()).toBe(201);
  await expect(page.getByRole('article').filter({hasText:`Publicación nueva ${info.project.name}`})).toBeVisible({timeout:12000});
  await expect(page.getByLabel('Título de la conversación')).toHaveValue('Un borrador que quiero conservar');
  await expect(page.getByLabel('Filtrar conversaciones por tema')).toHaveValue('anime');
 } finally {await a.close();await b.close();}
});

test('Plaza se recupera de un fallo inicial sin perder el borrador', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`retry_list_${info.project.name}`);const headers={Origin:'http://127.0.0.1:4190'};
  expect((await a.request.post('/api/plaza/posts',{headers,data:{topic:'cultura',title:`Vuelve la lista ${info.project.name}`,body:'Hola'}})).status()).toBe(201);
  const page=await a.newPage();await page.route('**/api/plaza/posts?*',route=>route.fulfill({status:503,json:{error:'temporary'}}),{times:1});
  await page.goto('/#plaza');
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar las conversaciones');
  await page.getByRole('button', {name:'Publicar', exact:true}).click();
  await page.getByLabel('Título de la conversación').fill('Borrador durante la falla');
  await expect(page.getByRole('article').filter({hasText:`Vuelve la lista ${info.project.name}`})).toBeVisible({timeout:12000});
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByLabel('Título de la conversación')).toHaveValue('Borrador durante la falla');
 } finally {await a.close();}
});

test('Plaza informa y recupera una interrupción al actualizar', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`retry_update_a_${info.project.name}`);await register(b,`retry_update_b_${info.project.name}`);
  const headers={Origin:'http://127.0.0.1:4190'},page=await a.newPage();
  expect((await b.request.post('/api/plaza/posts',{headers,data:{topic:'cultura',title:`Antes del corte ${info.project.name}`,body:'Hola'}})).status()).toBe(201);
  await page.goto('/#plaza');await expect(page.getByRole('article').filter({hasText:`Antes del corte ${info.project.name}`})).toBeVisible();
  await page.getByRole('button', {name:'Publicar', exact:true}).click();
  await page.getByLabel('Título de la conversación').fill('Borrador durante la interrupción');
  await page.route('**/api/plaza/posts?*',route=>route.fulfill({status:503,json:{error:'temporary'}}),{times:1});
  expect((await b.request.post('/api/plaza/posts',{headers,data:{topic:'cultura',title:`Después del corte ${info.project.name}`,body:'Hola'}})).status()).toBe(201);
  await expect(page.getByRole('alert')).toContainText('No pudimos actualizar las conversaciones',{timeout:10000});
  await page.getByRole('alert').screenshot({path:info.outputPath('aviso-interrupcion.png')});
  expect((await new AxeBuilder({page}).include('p[role="alert"]').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await expect(page.getByRole('article').filter({hasText:`Antes del corte ${info.project.name}`})).toBeVisible();
  await expect(page.getByRole('article').filter({hasText:`Después del corte ${info.project.name}`})).toBeVisible({timeout:12000});
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByLabel('Título de la conversación')).toHaveValue('Borrador durante la interrupción');
 } finally {await a.close();await b.close();}
});

test('Plaza descarta actualizaciones anteriores al cambiar el filtro', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`live_filter_${info.project.name}`);const headers={Origin:'http://127.0.0.1:4190'};
  const oldTitle=`Anime anterior ${info.project.name}`,newTitle=`Cocina vigente ${info.project.name}`;
  for(const [topic,title] of [['anime',oldTitle],['cocina',newTitle]]) expect((await a.request.post('/api/plaza/posts',{headers,data:{topic,title,body:'Hola'}})).status()).toBe(201);
  const page=await a.newPage();await page.goto('/#plaza');await page.getByLabel('Filtrar conversaciones por tema').selectOption('anime');
  await expect(page.getByRole('article').filter({hasText:oldTitle})).toBeVisible();
  let release!:()=>void;const hold=new Promise<void>(resolve=>{release=resolve;});let completed!:()=>void;const delivered=new Promise<void>(resolve=>{completed=resolve;});let intercepted=false;
  await page.route('**/api/plaza/posts?*',async route=>{const url=new URL(route.request().url());if(url.searchParams.get('topic')==='anime'){const response=await route.fetch();intercepted=true;await hold;await route.fulfill({response});completed();}else await route.continue();});
  try {
   await expect.poll(()=>intercepted,{timeout:10000}).toBe(true);
   await page.getByLabel('Filtrar conversaciones por tema').selectOption('cocina');
   await expect(page.getByRole('article').filter({hasText:newTitle})).toBeVisible();
  } finally {release();}
  await delivered;
  await expect(page.getByRole('article').filter({hasText:oldTitle})).toHaveCount(0);
  await expect(page.getByRole('article').filter({hasText:newTitle})).toBeVisible();
 } finally {await a.close();}
});

test('Plaza avisa sin borrar las páginas antiguas que se están leyendo', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`live_pages_a_${info.project.name}`);await register(b,`live_pages_b_${info.project.name}`);const headers={Origin:'http://127.0.0.1:4190'};
  for(let n=0;n<55;n++) expect((await a.request.post('/api/plaza/posts',{headers,data:{topic:'anime',title:`Lista antigua ${info.project.name} ${n}`,body:'Hola'}})).status()).toBe(201);
  const page=await a.newPage();await page.goto('/#plaza');await page.getByLabel('Filtrar conversaciones por tema').selectOption('anime');
  await page.getByRole('button',{name:'Cargar más conversaciones'}).click();
  await expect(page.getByRole('article').filter({hasText:`Lista antigua ${info.project.name}`})).toHaveCount(55);
  await page.getByRole('button', {name:'Publicar', exact:true}).click();
  await page.getByLabel('Título de la conversación').fill('Borrador conservado');
  expect((await b.request.post('/api/plaza/posts',{headers,data:{topic:'anime',title:`Llegó otra ${info.project.name}`,body:'Hola'}})).status()).toBe(201);
  const update=page.getByRole('button',{name:'Actualizar conversaciones'});await expect(update).toBeVisible({timeout:12000});
  await update.focus();await expect(update).toBeFocused();await update.screenshot({path:info.outputPath('actualizar-conversaciones.png')});
  expect((await new AxeBuilder({page}).include('[aria-labelledby="conversations-title"]').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await expect(page.getByRole('article').filter({hasText:`Lista antigua ${info.project.name}`})).toHaveCount(55);
  await update.click();await expect(page.getByRole('article').filter({hasText:`Llegó otra ${info.project.name}`})).toBeVisible();
  await expect(page.getByLabel('Título de la conversación')).toHaveValue('Borrador conservado');
 } finally {await a.close();await b.close();}
});

test('los nuevos temas se pueden publicar y reconocen entre cuentas', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use}); const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`temas_a_${info.project.name}`); await register(b,`temas_b_${info.project.name}`);
  const page=await a.newPage(); await page.goto('/#plaza');
   await page.getByRole('button', {name:'Publicar', exact:true}).click();
 for (const text of ['Cocina y sabores','Música y conciertos','Anime, manga y cómics','Deporte y movimiento']) await expect(page.getByRole('region',{name:'Comparte una conversación'}).locator('select').getByRole('option',{name:text})).toHaveCount(1);
 await page.getByRole('region',{name:'Comparte una conversación'}).locator('select').selectOption('anime'); await page.getByLabel('Título de la conversación').fill(`Anime ${info.project.name}`); await page.getByLabel('Tu publicación').fill('¿Qué serie recomendarías?'); await page.getByRole('button',{name:'Publicar',exact:true}).click();
  const other=await b.newPage(); await other.goto('/#plaza'); const post=other.getByRole('article').filter({hasText:`Anime ${info.project.name}`}); await expect(post).toContainText('Anime y cómics');
  await other.getByLabel('Filtrar conversaciones por tema').selectOption('cocina'); await expect(post).toHaveCount(0);
  await other.getByLabel('Filtrar conversaciones por tema').selectOption('anime'); await expect(post).toBeVisible();
 } finally {await a.close(); await b.close();}
});

test('crear publicación permite preparar imagen y reintentar su subida sin duplicar', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`draft_a_${info.project.name}`); await register(b,`draft_b_${info.project.name}`);
  const page=await a.newPage(); await page.goto('/#plaza');
  await page.getByRole('button', {name:'Publicar', exact:true}).click();
  await page.getByLabel('Título de la conversación').fill(`Imagen inicial ${info.project.name}`);
  await page.getByLabel('Tu publicación').fill('Una imagen con mi publicación');
  const compose=page.getByRole('region',{name:'Comparte una conversación'});
  const imageButton=compose.getByRole('button',{name:'Adjuntar imagen'}), stickerButton=compose.getByRole('button',{name:'Elegir sticker'});
  await expect(imageButton).toBeVisible(); await expect(stickerButton).toBeVisible();
  const box=await stickerButton.boundingBox(); expect(box!.width).toBeLessThan(100);
  await imageButton.click(); const image=await sharp({create:{width:100,height:100,channels:3,background:'#285d4c'}}).png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({name:'imagen.png',mimeType:'image/png',buffer:image});
  await page.getByRole('dialog').getByRole('button',{name:'Adjuntar imagen',exact:true}).click();
  await expect(page.getByText('Imagen lista para publicar')).toBeVisible();
  await compose.screenshot({path:info.outputPath('publicacion-con-imagen.png')});
  let fail=true; await page.route('**/api/plaza/images/post/**',async route=>{if(fail){fail=false;await route.fulfill({status:503,body:'{}'});}else await route.continue();});
  await compose.getByRole('button',{name:'Publicar',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('publicación se guardó');
  await page.getByRole('button',{name:'Reintentar imagen'}).click();
  const other=await b.newPage(); await other.goto('/#plaza');
  const cards=other.getByRole('article').filter({hasText:`Imagen inicial ${info.project.name}`});
  await expect(cards).toHaveCount(1); await expect(cards.getByRole('button',{name:'Ampliar imagen compartida'})).toBeVisible();
 } finally {await a.close();await b.close();}
});

test("páginas de encuentros permiten avanzar y volver", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(context, `pages_${info.project.name}`);
    await context.route("**/api/activities?*", async route => {
      const offset = new URL(route.request().url()).searchParams.get("offset");
      const meeting = { id: offset === "200" ? "segundo" : "primero", title: offset === "200" ? "Encuentro siguiente" : "Primer encuentro", startsAt: "2030-01-01T12:00:00.000Z", minimum: 3, maximum: 4, reserved: 0, mine: false, accessible: false, bookingOpen: true, ended: false };
      await route.fulfill({ json: { activities: [meeting], nextOffset: offset === "200" ? null : 200 } });
    });
    const page = await context.newPage(); await page.goto('/#discover');
    await expect(page.getByRole('heading', { name: 'Primer encuentro' })).toBeVisible();
    await page.getByRole('button', { name: 'Más encuentros' }).click();
    await expect(page.getByRole('heading', { name: 'Encuentro siguiente' })).toBeVisible();
    expect((await new AxeBuilder({ page }).include('nav[aria-label="Páginas de encuentros"]').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath('paginas-encuentros.png'), fullPage: true });
    await page.getByRole('button', { name: 'Encuentros anteriores' }).click();
    await expect(page.getByRole('heading', { name: 'Primer encuentro' })).toBeVisible();
  } finally { await context.close(); }
});

async function register(context: BrowserContext, name: string) {
  const origin = "http://127.0.0.1:4190";
  const headers = { Origin: origin };
  expect((await context.request.post(`${origin}/api/auth/register`, { headers, data: { username: name, alias: name, adult: true, password: "Una contraseña larga de prueba 123" } })).status()).toBe(201);
  const email = `${name}@example.test`;
  expect((await context.request.post(`${origin}/api/auth/email-code`, { headers, data: { email, adult: true } })).status()).toBe(200);
  const { code } = JSON.parse(await readFile(join(tmpdir(), "afinia-test-pilot-mailbox", createHash("sha256").update(email).digest("hex") + ".json"), "utf8"));
  expect((await context.request.post(`${origin}/api/auth/confirm-email`, { headers, data: { code } })).status()).toBe(200);
}
test('La Plaza actualiza respuestas mientras conserva el borrador', async ({ browser }, info) => {
  const a = await browser.newContext({ baseURL: 'http://127.0.0.1:4190', ...info.project.use });
  const b = await browser.newContext({ baseURL: 'http://127.0.0.1:4190', ...info.project.use });
  try {
    await register(a, `liveplaza_a_${info.project.name}`); await register(b, `liveplaza_b_${info.project.name}`);
    const headers = { Origin: 'http://127.0.0.1:4190' };
    const { post } = await (await a.request.post('/api/plaza/posts', { headers, data: { topic: 'cultura', title: `Charla activa ${info.project.name}`, body: 'Hablemos' } })).json();
    const page = await a.newPage(); await page.goto('/#plaza');
    await page.getByRole('article').filter({ hasText: `Charla activa ${info.project.name}` }).getByRole('button', { name: 'Leer y responder' }).click();
    await page.getByLabel('Tu respuesta').fill('Estoy escribiendo una respuesta');
    expect((await b.request.post(`/api/plaza/posts/${post.id}/replies`, { headers, data: { body: 'Una respuesta nueva' } })).status()).toBe(201);
    await expect(page.getByText('Una respuesta nueva', { exact: true })).toBeVisible({ timeout: 12000 });
    await expect(page.getByLabel('Tu respuesta')).toHaveValue('Estoy escribiendo una respuesta');
  } finally { await a.close(); await b.close(); }
});
test('una conversación extensa permite ver respuestas anteriores y volver a las recientes', async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4190', ...info.project.use });
  try {
    await register(context, `reply_pages_ui_${info.project.name}`);
    const { post } = await (await context.request.post('/api/plaza/posts', { headers: { Origin: 'http://127.0.0.1:4190' }, data: { topic: 'cultura', title: `Historial largo ${info.project.name}`, body: 'Hola' } })).json();
    await context.route(`**/api/plaza/posts/${post.id}/replies?*`, async route => {
      const old = new URL(route.request().url()).searchParams.has('cursor');
      await route.fulfill({ json: { replies: [{ id: old ? 'old' : 'new', postId: post.id, authorId: 'other', author: 'Alguien', body: old ? 'Una respuesta anterior' : 'La respuesta reciente', ...(!old ? {replyTo:'old',quote:{id:'old',name:'Alguien',summary:'Una respuesta anterior'}} : {}) }], nextCursor: old ? null : 'cursor-anterior' } });
    });
    const page = await context.newPage(); await page.goto('/#plaza');
    await page.getByRole('article').filter({ hasText: `Historial largo ${info.project.name}` }).getByRole('button', { name: 'Leer y responder' }).click();
    await expect(page.getByText('La respuesta reciente')).toBeVisible();
    await expect(page.locator('.reply-quote').getByText('Una respuesta anterior')).toBeVisible();
    await expect(page.getByRole('button',{name:'Ver mensaje original de Alguien'})).toHaveCount(0);
    await page.getByLabel('Tu respuesta').fill('Un borrador');
    await page.getByRole('button', { name: 'Ver respuestas anteriores' }).click();
    await expect(page.getByText('Una respuesta anterior')).toBeVisible();
    await expect(page.getByLabel('Tu respuesta')).toHaveValue('Un borrador');
    await page.getByRole('button', { name: 'Ver respuestas recientes' }).click();
    await expect(page.getByText('La respuesta reciente')).toBeVisible();
  } finally { await context.close(); }
});
test('el perfil se guarda en la cuenta y no se mezcla al cambiar de persona', async ({ browser }, info) => {
  const a = await browser.newContext({ baseURL: 'http://127.0.0.1:4190', ...info.project.use });
  const b = await browser.newContext({ baseURL: 'http://127.0.0.1:4190', ...info.project.use });
  try {
    await register(a, `perfil_ui_a_${info.project.name}`); await register(b, `perfil_ui_b_${info.project.name}`);
    const page = await a.newPage(); await page.goto('/#profile');
    await expect(page.getByText('Tu perfil y tu foto de Conexiones se guardan en tu cuenta de pruebas.')).toBeVisible();
    await page.getByRole('button', { name: 'Lectura', exact: true }).click();
    await page.getByRole('button', { name: 'Continuar', exact: false }).click();
    await page.getByLabel('Prefiero evitar temas íntimos').check();
    await page.getByRole('button', { name: 'Guardar mi perfil' }).click();
    await expect(page.getByText('Tu perfil quedó guardado en tu cuenta.')).toBeVisible();
    await page.goto('/#profile'); await expect(page.getByRole('button', { name: 'Lectura', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const other = await b.newPage(); await other.goto('/#profile');
    await expect(other.getByRole('button', { name: 'Lectura', exact: true })).toHaveAttribute('aria-pressed', 'false');
  } finally { await a.close(); await b.close(); }
});
test('foto de Conexiones requiere declaración y se puede quitar', async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4190', ...info.project.use });
  try {
    await register(context, `foto_ui_${info.project.name}`);
    const page = await context.newPage(); await page.goto('/#profile');
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXcAAAAASUVORK5CYII=', 'base64');
    await page.getByLabel('Elegir foto de galería').setInputFiles({ name:'foto.png', mimeType:'image/png', buffer:image });
    await expect(page.getByAltText('Vista previa de tu foto')).toBeVisible();
    await expect(page.getByRole('button', {name:'Guardar mi foto'})).toBeDisabled();
    await page.getByLabel('Declaro que aparezco en esta foto.').check();
    await page.getByRole('button', {name:'Guardar mi foto'}).click();
    await expect(page.getByText('Tu foto quedó guardada de forma privada.')).toBeVisible();
    await expect(page.getByRole('button', {name:'Editar mi perfil'}).locator('img')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', {name:'Editar mi perfil'}).locator('img')).toBeVisible();
    page.once('dialog', dialog => void dialog.accept()); await page.getByRole('button', {name:'Quitar mi foto'}).click();
    await expect(page.getByText('Quitaste tu foto de Conexiones.')).toBeVisible();
    await expect(page.getByRole('button', {name:'Editar mi perfil'}).locator('img')).toHaveCount(0);
  } finally { await context.close(); }
});
test('cada persona controla si revela su foto en una conexión', async ({ browser }, info) => {
  const a = await browser.newContext({ baseURL:'http://127.0.0.1:4190', ...info.project.use });
  const b = await browser.newContext({ baseURL:'http://127.0.0.1:4190', ...info.project.use });
  try {
    const nameA=`revela_a_${info.project.name}`, nameB=`revela_b_${info.project.name}`;
    await register(a,nameA); await register(b,nameB);
    const origin='http://127.0.0.1:4190', image=await sharp({create:{width:40,height:40,channels:3,background:'#285d4c'}}).png().toBuffer();
    for (const c of [a,b]) expect((await c.request.post('/api/account/profile/photo',{headers:{Origin:origin,'Content-Type':'image/png','X-Photo-Declaration':'yes'},data:image})).status()).toBe(201);
    const post=await (await a.request.post('/api/plaza/posts',{headers:{Origin:origin},data:{topic:'crear',title:'Tema de prueba',body:'Hola'}})).json();
    const invite=await (await b.request.post('/api/plaza/invitations',{headers:{Origin:origin},data:{kind:'post',contentId:post.post.id,note:''}})).json();
    expect((await a.request.post(`/api/plaza/invitations/${invite.invitation.id}/decision`,{headers:{Origin:origin},data:{action:'accept'}})).status()).toBe(200);
    const pa=await a.newPage(), pb=await b.newPage(); await pa.goto('/#connections'); await pb.goto('/#connections');
    await pa.getByRole('button',{name:'Abrir conversación'}).click(); await pb.getByRole('button',{name:'Abrir conversación'}).click();
    await expect(pb.getByLabel('Foto por descubrir')).toBeVisible();
    await expect(pb.locator('.connection-chat')).toBeVisible();
    await expect(pb.getByRole('button',{name:'Solicitar descubrir fotos'})).toBeVisible();
    await pb.screenshot({path:info.outputPath('desafio-conexion.png'),fullPage:true});
    await pa.getByRole('button',{name:'Solicitar descubrir fotos'}).click();
    await expect(pb.getByRole('button',{name:'Aceptar desafío'})).toBeVisible({timeout:10000});
    await pb.getByRole('button',{name:'Aceptar desafío'}).click();
    await expect(pa.getByText('0 de 10 vueltas')).toBeVisible({timeout:10000});
    for(let n=0;n<10;n++) for(const [context,side] of [[a,'a'],[b,'b']] as const) expect((await context.request.post(`/api/plaza/connections/${invite.invitation.id}/messages`,{headers:{Origin:origin},data:{clientId:`photo-ui-${side}-${n}-unique`,body:'Hola'}})).status()).toBe(201);
    await expect(pb.getByAltText(`Foto compartida por ${nameA}`)).toBeVisible({timeout:10000});
    await pb.getByRole('button',{name:'Reportar foto'}).click();
    await pb.getByRole('button',{name:'Registrar reporte'}).click();
    await expect(pb.getByRole('heading',{name:'Reporte registrado.'})).toBeVisible();
    await pb.getByRole('button',{name:'Entendido'}).click();
    expect((await a.request.delete('/api/account/profile/photo',{headers:{Origin:origin}})).status()).toBe(200);
    await expect(pb.getByAltText(`Foto compartida por ${nameA}`)).toHaveCount(0,{timeout:10000});
  } finally { await a.close(); await b.close(); }
});
test("borrado limitado de una cuenta sin actividad en la base de pruebas", async ({ browser }, info) => {
  test.skip(process.env.NEXAFIA_TEST_ERASURE !== "1", "Función de borrado limitada a fixture explícito");
  const person = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const operator = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(person, `erase_ui_${info.project.name}`); const headers = { Origin: "http://127.0.0.1:4190" };
    expect((await person.request.post("/api/privacy/request", { headers, data: { action: "submit" } })).status()).toBe(200);
    expect((await operator.request.post("/api/auth/login", { headers, data: { username: "moderator_fixture", password: "Una clave exclusiva del fixture 123" } })).status()).toBe(200);
    const page = await operator.newPage(); await page.goto("/#plaza"); await page.getByRole("button", { name: "Mi cuenta", exact: true }).click();
    await page.getByText("Cola de privacidad", { exact: true }).click(); const item = page.getByRole("article").filter({ hasText: `erase_ui_${info.project.name}` });
    await item.getByRole("button", { name: "Acusar recibo" }).click(); await expect(item.getByText("Recibida para revisión", { exact: true })).toBeVisible();
    await item.getByText("Borrado limitado de cuenta", { exact: true }).click({ timeout: 5000 });
    if (info.project.name === "mobile") expect(await item.getByLabel("Confirmación de borrado").evaluate((input) => parseFloat(getComputedStyle(input).fontSize))).toBeGreaterThanOrEqual(16);
    expect((await new AxeBuilder({ page }).include('[aria-label="Cuenta y reservas"]').withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath("borrado-limitado.png"), fullPage: true });
    await item.getByLabel("Confirmación de borrado").fill("BORRAR CUENTA"); page.once("dialog", (dialog) => void dialog.accept());
    await item.getByRole("button", { name: "Borrar cuenta de base activa" }).click();
    await expect(page.getByText(/Cuenta retirada de la base activa/)).toBeVisible();
    expect((await person.request.get("/api/session")).status()).toBe(401);
  } finally { await person.close(); await operator.close(); }
});
test("borrado limitado se detiene si la cuenta tiene actividad", async ({ browser }, info) => {
  test.skip(process.env.NEXAFIA_TEST_ERASURE !== "1", "Función de borrado limitada a fixture explícito");
  const person = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use }); const operator = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(person, `erase_busy_${info.project.name}`); const headers = { Origin: "http://127.0.0.1:4190" };
    expect((await person.request.post("/api/plaza/posts", { headers, data: { topic: "crear", title: "Mi publicación", body: "No debe borrarse" } })).status()).toBe(201);
    await person.request.post("/api/privacy/request", { headers, data: { action: "submit" } });
    await operator.request.post("/api/auth/login", { headers, data: { username: "moderator_fixture", password: "Una clave exclusiva del fixture 123" } });
    const page=await operator.newPage(); await page.goto("/#plaza"); await page.getByRole("button", { name: "Mi cuenta", exact: true }).click(); await page.getByText("Cola de privacidad", { exact: true }).click();
    const item=page.getByRole("article").filter({ hasText: `erase_busy_${info.project.name}` }); await item.getByRole("button", { name: "Acusar recibo" }).click();
    await item.getByText("Borrado limitado de cuenta", { exact: true }).click(); await item.getByLabel("Confirmación de borrado").fill("BORRAR CUENTA"); page.once("dialog", dialog=>void dialog.accept());
    await item.getByRole("button", { name: "Borrar cuenta de base activa" }).click(); await expect(item.getByText(/requiere revisión manual; no se borró/)).toBeVisible();
    expect((await person.request.get("/api/session")).status()).toBe(200);
  } finally { await person.close(); await operator.close(); }
});
test("solicitud de eliminación se registra y acusa recibo sin borrar la cuenta", async ({ browser }, info) => {
  const person = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const operator = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(person, `privacy_ui_${info.project.name}`);
    const headers = { Origin: "http://127.0.0.1:4190" };
    expect((await operator.request.post("/api/auth/login", { headers, data: { username: "moderator_fixture", password: "Una clave exclusiva del fixture 123" } })).status()).toBe(200);
    const first = await person.newPage(); await first.goto("/#plaza"); await first.getByRole("button", { name: "Mi cuenta", exact: true }).click();
    await first.getByText("Solicitud de eliminación de cuenta", { exact: true }).click({ timeout: 5000 });
    await first.getByRole("button", { name: "Registrar solicitud" }).click();
    await expect(first.getByText(/Solicitud registrada.*no se ha eliminado/i)).toBeVisible();
    expect((await new AxeBuilder({ page: first }).include('[aria-label="Cuenta y reservas"]').withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
    await first.screenshot({ path: info.outputPath("solicitud-privacidad.png"), fullPage: true });
    const second = await operator.newPage(); await second.goto("/#plaza"); await second.getByRole("button", { name: "Mi cuenta", exact: true }).click();
    await second.getByText("Cola de privacidad", { exact: true }).click();
    await expect(second.getByText("Página 1", { exact: true })).toBeVisible();
    const item = second.getByRole("article").filter({ hasText: `privacy_ui_${info.project.name}` });
    await item.getByRole("button", { name: "Ver inventario de datos" }).click({ timeout: 5000 });
    await expect(item.getByText("Cuentas: 1", { exact: true })).toBeVisible();
    await expect(item.getByText(/No examina respaldos/)).toBeVisible();
    expect((await new AxeBuilder({ page: second }).include('[aria-label="Cuenta y reservas"]').withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
    await second.screenshot({ path: info.outputPath("inventario-privacidad.png"), fullPage: true });
    await item.getByRole("button", { name: "Acusar recibo" }).click();
    await expect(item.getByText("Recibida para revisión", { exact: true })).toBeVisible();
    await first.getByRole("button", { name: "Actualizar estado de solicitud" }).click();
    await expect(first.getByText(/Recibida para revisión.*no se ha eliminado/i)).toBeVisible();
    await first.getByRole("button", { name: "Cancelar solicitud" }).click();
    await expect(first.getByText(/Solicitud cancelada/)).toBeVisible();
    expect((await person.request.get("/api/session")).status()).toBe(200);
  } finally { await person.close(); await operator.close(); }
});
test("dos cuentas comparten publicaciones y respuestas tras recargar", async ({ browser }, info) => {
  const a = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const b = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(a, `ana_${info.project.name}`); await register(b, `bea_${info.project.name}`);
    const ana: Page = await a.newPage(); const bea: Page = await b.newPage();
    const title = `Una idea para compartir ${info.project.name}`;
    await ana.goto("/#plaza");
    await expect(ana.getByText(/Lo que compartes se guarda solo en este navegador/)).toHaveCount(0);
    await ana.getByRole('button', {name:'Publicar', exact:true}).click();
    await ana.getByLabel("Título de la conversación").fill(title);
    await ana.getByLabel("Tu publicación").fill("¿Qué actividad les gustaría explorar?");
    await ana.getByRole("button", { name: "Publicar", exact: true }).click();
    await expect(ana.getByText(title, { exact: true })).toBeVisible();
    await bea.goto("/#plaza");
    await expect(bea.getByText(title, { exact: true })).toBeVisible();
    await bea.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Leer y responder", exact: true }).click();
    await expect(bea.getByLabel("Título de la conversación")).not.toBeVisible();
    await expect(bea.getByRole("button", { name: "Volver a La Plaza" })).toBeVisible();
    await bea.goBack();
    await expect(bea.getByRole("button",{name:"Publicar",exact:true})).toBeVisible();
 await expect(bea.getByLabel("Título de la conversación")).not.toBeVisible();
    await bea.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Leer y responder", exact: true }).click();
    await bea.getByLabel("Tu respuesta").fill("Una caminata tranquila");
    await bea.getByRole("button", { name: "Responder", exact: true }).click();
    await ana.reload();
    await ana.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Leer y responder", exact: true }).click();
    await expect(ana.getByText("Una caminata tranquila", { exact: true })).toBeVisible();
    expect(await ana.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await ana.screenshot({ path: info.outputPath("plaza.png"), fullPage: true });
    await bea.getByRole("button", { name: "Editar respuesta", exact: true }).click();
    await bea.getByLabel("Tu respuesta").fill("Una caminata junto al mar");
    await bea.getByRole("button", { name: "Guardar respuesta", exact: true }).click();
    await expect(bea.getByText("Una caminata junto al mar", { exact: true })).toBeVisible();
    await ana.getByRole("button", { name: "Volver a La Plaza" }).click();
    await ana.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Editar publicación", exact: true }).click();
    await ana.getByLabel("Tu publicación").fill("Una pregunta actualizada para compartir");
    await ana.getByRole("button", { name: "Guardar cambios", exact: true }).click();
    await bea.reload();
    await expect(bea.getByRole("article").filter({ hasText: title }).getByText("Una pregunta actualizada para compartir", { exact: true })).toBeVisible();
  } finally { await a.close(); await b.close(); }
});

test("al cambiar de conversación una respuesta tardía no mezcla los hilos", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(context, `hilos_${info.project.name}`);
    const page = await context.newPage();
    const headers = { Origin: "http://127.0.0.1:4190" };
    const first = await (await context.request.post("/api/plaza/posts", { headers, data: { topic: "crear", title: `Primera ${info.project.name}`, body: "Primera conversación" } })).json();
    const second = await (await context.request.post("/api/plaza/posts", { headers, data: { topic: "crear", title: `Segunda ${info.project.name}`, body: "Segunda conversación" } })).json();
    await context.request.post(`/api/plaza/posts/${first.post.id}/replies`, { headers, data: { body: "Respuesta de primera" } });
    await context.request.post(`/api/plaza/posts/${second.post.id}/replies`, { headers, data: { body: "Respuesta de segunda" } });
    let release: () => void = () => {};
    const delayed = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**/api/plaza/posts/${first.post.id}/replies?*`, async (route) => { await delayed; await route.continue(); });
    await page.goto("/#plaza");
    await page.getByRole("article").filter({ hasText: `Primera ${info.project.name}` }).getByRole("button", { name: "Leer y responder" }).click();
    await page.getByRole("button", { name: "Volver a La Plaza" }).click();
    await page.getByRole("article").filter({ hasText: `Segunda ${info.project.name}` }).getByRole("button", { name: "Leer y responder" }).click();
    await expect(page.getByText("Respuesta de segunda", { exact: true })).toBeVisible();
    const firstResponse = page.waitForResponse((r) => r.url().includes(`/posts/${first.post.id}/replies`));
    release(); await firstResponse; await page.waitForTimeout(250);
    await expect(page.getByText("Respuesta de primera", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Respuesta de segunda", { exact: true })).toBeVisible();
  } finally { await context.close(); }
});

test("si se guarda una publicación pero falla la actualización, no invita a duplicarla", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(context, `fallo_${info.project.name}`);
    const page = await context.newPage();
    await page.goto("/#plaza");
    await page.getByRole('button', {name:'Publicar', exact:true}).click();
    await page.getByLabel("Título de la conversación").fill(`Una vez ${info.project.name}`);
    await page.getByLabel("Tu publicación").fill("No quiero duplicar esta publicación");
    await page.route("**/api/plaza/posts{,?*}", async (route) => {
      if (route.request().method() === "GET") await route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
      else await route.continue();
    });
    await page.getByRole("button", { name: "Publicar", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("Tu publicación se guardó");
    await expect(page.getByRole("button",{name:"Publicar",exact:true})).toBeFocused();
 await page.getByRole("button",{name:"Publicar",exact:true}).click();
 await expect(page.getByLabel("Título de la conversación")).toHaveValue("");
  } finally { await context.close(); }
});

test("un reporte de Plaza se revisa y puede retirar el contenido", async ({ browser }, info) => {
  const author = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const reporter = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const moderator = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(author, `autor_${info.project.name}`); await register(reporter, `lector_${info.project.name}`);
    const headers = { Origin: "http://127.0.0.1:4190" };
    expect((await moderator.request.post("/api/auth/login", { headers, data: { username: "moderator_fixture", password: "Una clave exclusiva del fixture 123" } })).status()).toBe(200);
    const title = `Caso de revisión ${info.project.name}`;
    expect((await author.request.post("/api/plaza/posts", { headers, data: { topic: "crear", title, body: "Contenido para revisar" } })).status()).toBe(201);
    const reader = await reporter.newPage();
    await reader.goto("/#plaza");
    await reader.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Reportar publicación" }).click();
    await reader.getByLabel("Qué ocurrió").fill("Una explicación de prueba");
    await reader.getByRole("button", { name: "Registrar reporte" }).click();
    await expect(reader.getByText(/quedó en la cola de revisión/)).toBeVisible();
    await reader.getByRole("button", { name: "Entendido" }).click();
    await expect(reader.getByText(title, { exact: true })).toBeVisible();
    const review = await moderator.newPage();
    await review.goto("/#plaza");
    await review.getByText("Revisión de Plaza · moderación", { exact: true }).click();
    const caseRow = review.getByRole("article").filter({ hasText: title }).filter({ has: review.getByLabel("Decisión de Plaza") });
    await expect(caseRow.getByText("Contenido para revisar", { exact: true })).toBeVisible();
    expect((await new AxeBuilder({ page: review }).include(".real-plaza").withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
    expect(await review.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await review.screenshot({ path: info.outputPath("revision-plaza.png"), fullPage: true });
    await caseRow.getByLabel("Decisión de Plaza").selectOption("hide");
    await caseRow.getByLabel("Justificación de Plaza").fill("Revisión de prueba realizada");
    await caseRow.getByRole("button", { name: "Guardar decisión de Plaza" }).click();
    await expect(review.getByRole("article").filter({ hasText: title }).getByText("Revisado", { exact: true })).toBeVisible();
    await reader.reload();
    await expect(reader.getByText(title, { exact: true })).toHaveCount(0);
  } finally { await author.close(); await reporter.close(); await moderator.close(); }
});

test("una persona puede reportar una respuesta compartida", async ({ browser }, info) => {
  const author = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const reader = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(author, `resp_autor_${info.project.name}`); await register(reader, `resp_lector_${info.project.name}`);
    const headers = { Origin: "http://127.0.0.1:4190" };
    const title = `Respuesta revisable ${info.project.name}`;
    const post = await (await author.request.post("/api/plaza/posts", { headers, data: { topic: "crear", title, body: "Inicio de la conversación" } })).json();
    await author.request.post(`/api/plaza/posts/${post.post.id}/replies`, { headers, data: { body: "Respuesta para revisión" } });
    const page = await reader.newPage(); await page.goto("/#plaza");
    await page.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Leer y responder" }).click();
    await page.getByRole("article").filter({ hasText: "Respuesta para revisión" }).getByRole("button", { name: "Reportar respuesta" }).click();
    await page.getByRole("button", { name: "Registrar reporte" }).click();
    await expect(page.getByText(/quedó en la cola de revisión/)).toBeVisible();
  } finally { await author.close(); await reader.close(); }
});

test("bloquear y desbloquear una persona actualiza La Plaza", async ({ browser }, info) => {
  const author = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const viewer = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(author, `bloq_autor_${info.project.name}`); await register(viewer, `bloq_lector_${info.project.name}`);
    const title = `Tema para bloquear ${info.project.name}`;
    await author.request.post("/api/plaza/posts", { headers: { Origin: "http://127.0.0.1:4190" }, data: { topic: "crear", title, body: "Contenido compartido" } });
    const page = await viewer.newPage(); page.on("dialog", (d) => void d.accept()); await page.goto("/#plaza");
    await page.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Bloquear persona" }).click();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    await page.getByText("Personas bloqueadas", { exact: true }).click();
    await expect(page.getByText(`bloq_autor_${info.project.name}`, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: `Desbloquear bloq_autor_${info.project.name}` }).click();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  } finally { await author.close(); await viewer.close(); }
});

test("la autora apela una retirada y otra moderadora puede revisarla", async ({ browser }, info) => {
  const contexts = await Promise.all(Array.from({ length: 4 }, () => browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use })));
  const [author, reporter, modA, modB] = contexts;
  try {
    await register(author, `apel_autora_${info.project.name}`); await register(reporter, `apel_lector_${info.project.name}`);
    const headers = { Origin: "http://127.0.0.1:4190" };
    for (const [ctx, username] of [[modA, "moderator_fixture"], [modB, "moderator_fixture_second"]] as const)
      expect((await ctx.request.post("/api/auth/login", { headers, data: { username, password: "Una clave exclusiva del fixture 123" } })).status()).toBe(200);
    const title = `Contenido apelado ${info.project.name}`;
    const post = await (await author.request.post("/api/plaza/posts", { headers, data: { topic: "crear", title, body: "Texto original" } })).json();
    const report = await (await reporter.request.post("/api/plaza/reports", { headers, data: { kind: "post", contentId: post.post.id, reason: "spam", note: "Observación privada" } })).json();
    expect((await modA.request.post("/api/plaza/moderation/actions", { headers, data: { reportId: report.id, action: "hide", reason: "Revisión inicial" } })).status()).toBe(200);
    const page = await author.newPage(); await page.goto("/#plaza");
    await page.getByText("Mis contenidos retirados", { exact: true }).click();
    const action = page.getByRole("article").filter({ hasText: title });
    await action.getByLabel("Por qué solicitas una revisión").fill("Solicito otra revisión del contenido");
    await action.getByRole("button", { name: "Enviar apelación" }).click();
    await expect(action.getByText("Apelación pendiente", { exact: true })).toBeVisible();
    const review = await modB.newPage(); await review.goto("/#plaza");
    await review.getByText("Apelaciones de Plaza · moderación", { exact: true }).click();
    const item = review.getByRole("article").filter({ hasText: title });
    await item.getByLabel("Resultado de la revisión").selectOption("restore");
    await item.getByLabel("Justificación de la revisión").fill("Revisado por otra moderadora");
    await item.getByRole("button", { name: "Guardar revisión" }).click();
    await expect(item.getByText("Apelación aceptada", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  } finally { for (const context of contexts) await context.close(); }
});

test('la lista permite consultar conexiones anteriores y regresar', async ({browser},info) => {
 const context=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(context,`list_ui_${info.project.name}`);
  await context.route('**/api/plaza/connections?*',async route=>{
   const old=new URL(route.request().url()).searchParams.has('cursor');
   await route.fulfill({json:{connections:[{id:old?'older':'newer',senderId:'a',recipientId:'b',person:old?'Conexión anterior':'Conexión reciente',note:'',status:'closed'}],nextCursor:old?null:'cursor-anterior'}});
  });
  const page=await context.newPage(); await page.goto('/#connections'); await expect(page.getByRole('heading',{name:'Conexión reciente'})).toBeVisible();
  await page.getByRole('button',{name:'Ver conexiones anteriores'}).click(); await expect(page.getByRole('heading',{name:'Conexión anterior'})).toBeVisible();
  await page.getByRole('button',{name:'Ver conexiones recientes'}).click(); await expect(page.getByRole('heading',{name:'Conexión reciente'})).toBeVisible();
 } finally {await context.close();}
});

test('recorrer mensajes privados antiguos conserva el borrador', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use}); const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`hist_ui_a_${info.project.name}`); await register(b,`hist_ui_b_${info.project.name}`); const headers={Origin:'http://127.0.0.1:4190'};
  const {post}=await (await b.request.post('/api/plaza/posts',{headers,data:{topic:'cultura',title:'Historial privado',body:'Hola'}})).json();
  const {invitation}=await (await a.request.post('/api/plaza/invitations',{headers,data:{kind:'post',contentId:post.id,note:''}})).json();
  expect((await b.request.post(`/api/plaza/invitations/${invitation.id}/decision`,{headers,data:{action:'accept'}})).status()).toBe(200);
  for(let i=0;i<101;i++) expect((await b.request.post(`/api/plaza/connections/${invitation.id}/messages`,{headers,data:{clientId:`hist-ui-${String(i).padStart(4,'0')}`,body:`Historia ${i}`}})).status()).toBe(201);
  const page=await a.newPage(); await page.goto('/#connections'); await page.getByRole('button',{name:'Abrir conversación'}).click();
  await expect(page.getByText('Historia 100',{exact:true})).toBeVisible(); await page.getByLabel('Mensaje privado').fill('Borrador guardado');
  await page.getByRole('button',{name:'Ver mensajes anteriores'}).click(); await expect(page.getByText('Historia 50',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Ver mensajes anteriores'}).click(); await expect(page.getByText('Historia 0',{exact:true})).toBeVisible();
  await expect(page.getByLabel('Mensaje privado')).toHaveValue('Borrador guardado');
  await page.getByRole('article').filter({hasText:'Historia 0'}).getByRole('button',{name:'Responder a este mensaje'}).click();
  await page.getByLabel('Mensaje privado').fill('Respuesta a historia antigua'); await page.getByRole('button',{name:'Enviar mensaje'}).click();
  const answer=page.getByRole('article').filter({hasText:'Respuesta a historia antigua'});
  await expect(answer.locator('.reply-quote').getByText('Historia 0',{exact:true})).toBeVisible();
  await expect(answer.getByRole('button',{name:/Ver mensaje original/})).toHaveCount(0);
 } finally {await a.close();await b.close();}
});

test("dos personas aceptan una solicitud antes de conversar en privado", async ({ browser }, info) => {
  const ana = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const bea = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(ana, `conexion_ana_${info.project.name}`); await register(bea, `conexion_bea_${info.project.name}`);
    const title = `Una conversación para conectar ${info.project.name}`;
    await bea.request.post("/api/plaza/posts", { headers: { Origin: "http://127.0.0.1:4190" }, data: { topic: "crear", title, body: "Una idea compartida" } });
    const first = await ana.newPage(); await first.goto("/#plaza");
    await first.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Seguir conversando" }).click();
    await first.getByLabel("Mensaje de invitación").fill("Me gustaría conversar sobre tu idea");
    await first.getByLabel(/Acepto que nuestras fotos se compartan automáticamente/).check();
    await first.getByRole("button", { name: "Enviar solicitud" }).click();
    await expect(first.getByText(/Solicitud enviada/)).toBeVisible();
    await first.goto("/#connections");
    await expect(first.getByText("Esperando respuesta", { exact: true })).toBeVisible();
    await expect(first.getByRole("button", { name: "Abrir conversación" })).toHaveCount(0);
    const second = await bea.newPage(); await second.goto("/#connections");
    await second.getByLabel(/Acepto que nuestras fotos se compartan automáticamente/).check();
    await second.getByRole("button", { name: "Aceptar solicitud" }).click();
    await second.getByRole("button", { name: "Abrir conversación" }).click();
    await expect(second.getByRole("heading", { name: "Tus solicitudes y conexiones" })).not.toBeVisible();
    await second.getByRole("button", { name: "Volver a Conexiones" }).click();
    await expect(second.getByRole("heading", { name: "Tus solicitudes y conexiones" })).toBeVisible();
    await second.getByRole("button", { name: "Abrir conversación" }).click();
    await second.getByLabel("Mensaje privado").fill("Hola, conversemos");
    await second.getByRole("button", { name: "Enviar mensaje" }).click();
    await expect(first.getByText("Conexión aceptada", { exact: true })).toBeVisible({ timeout: 12000 });
    await Promise.all([first.waitForResponse((response) => response.url().endsWith("/seen") && response.status() === 200, { timeout: 8000 }), first.getByRole("button", { name: "Abrir conversación" }).click()]);
    const seenNewMessage = first.waitForResponse((response) => response.url().endsWith("/seen") && response.status() === 200, { timeout: 12000 });
    await second.getByLabel("Mensaje privado").fill("Mensaje nuevo sin actualizar la página");
    await second.getByRole("button", { name: "Enviar mensaje" }).click();
    await expect(first.getByText("Mensaje nuevo sin actualizar la página", { exact: true })).toBeVisible({ timeout: 12000 });
    await seenNewMessage;
    second.once("dialog", (dialog) => void dialog.accept());
    await second.getByRole("article").filter({ hasText: "Mensaje nuevo sin actualizar la página" }).getByRole("button", { name: "Retirar mensaje" }).click();
    await expect(first.getByText("Mensaje nuevo sin actualizar la página", { exact: true })).toHaveCount(0, { timeout: 12000 });
    expect((await new AxeBuilder({ page: first }).include(".real-plaza").withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
    await first.screenshot({ path: info.outputPath("conexiones.png"), fullPage: true });
    await first.getByRole("article").filter({ hasText: "Hola, conversemos" }).getByRole("button", { name: "Reportar mensaje" }).click();
    await first.getByRole("button", { name: "Registrar reporte" }).click();
    await expect(first.getByText(/quedó en la cola de revisión/)).toBeVisible();
    await first.getByRole("button", { name: "Entendido" }).click();
    first.on("dialog", (dialog) => void dialog.accept());
    await first.getByRole("button", { name: "Bloquear persona" }).click();
    await expect(first.getByText("Hola, conversemos", { exact: true })).toHaveCount(0);
    await expect(second.getByRole("button", { name: "Abrir conversación" })).toHaveCount(0, { timeout: 12000 });
    await expect(second.getByText("Mensaje nuevo sin actualizar la página", { exact: true })).toHaveCount(0, { timeout: 12000 });
    expect(await first.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await ana.close(); await bea.close(); }
});

test("los encuentros explican por qué no aceptan reservas", async ({browser},info) => {
  const user=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
  try {
    await register(user,`disponibilidad_${info.project.name}`);
    const page=await user.newPage();
    const common={startsAt:'2099-01-01T12:00:00.000Z',minimum:3,maximum:4,mine:false,accessible:false,ended:false};
    await page.route('**/api/activities*',route=>route.fulfill({json:{activities:[{...common,id:'full',title:'Encuentro completo',reserved:4,bookingOpen:true},{...common,id:'closed',title:'Encuentro cerrado',reserved:1,bookingOpen:false}],nextOffset:null}}));
    await page.goto('/#discover');
    await expect(page.getByRole('article').filter({hasText:'Encuentro completo'}).getByText('Cupos completos')).toBeVisible();
    await expect(page.getByRole('article').filter({hasText:'Encuentro cerrado'}).getByText('Reservas cerradas')).toBeVisible();
  } finally {await user.close();}
});

test("el piloto explica qué se comparte y la agenda no muestra ejemplos", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(context, `agenda_privada_${info.project.name}`);
    const page = await context.newPage();
    await page.goto("/#agenda");
    await expect(page.getByRole("heading", { name: "Mi agenda", exact: true })).toBeVisible();
    await expect(page.getByText("Aún no tienes reservas.", { exact: false })).toBeVisible();
    await expect(page.getByText(/Fechas y reservas de ejemplo/)).toHaveCount(0);
    await page.getByRole("button", { name: "Cómo funciona" }).click();
    const privacy = page.getByRole("dialog", { name: "Tu espacio, tus decisiones" });
    await expect(privacy).toContainText("tus publicaciones y respuestas se guardan en el servidor");
    await expect(privacy.getByRole("button", { name: "Borrar todos mis datos de prueba" })).toHaveCount(0);
    expect((await new AxeBuilder({ page }).include("dialog[open]").withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath("privacidad-del-piloto.png") });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Descubrir encuentros" }).click();
    await expect(page).toHaveURL(/#discover$/);
  } finally { await context.close(); }
});

test("una reserva explica cuándo estará disponible el acceso", async ({browser},info) => {
  const user=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
  try {
    await register(user,`horario_${info.project.name}`);
    const page=await user.newPage();
    await page.route('**/api/activities*',route=>route.fulfill({json:{activities:[{id:'proximo',title:'Encuentro futuro',startsAt:'2099-01-01T12:00:00.000Z',minimum:3,maximum:4,reserved:1,mine:true,accessible:false,bookingOpen:true,ended:false}],nextOffset:null}}));
    await page.goto('/#discover');
    const card=page.getByRole('article').filter({hasText:'Encuentro futuro'});
    await expect(card.getByRole('button',{name:'Entrar al encuentro'})).toBeDisabled();
    await expect(card.getByText(/cinco minutos antes/)).toBeVisible();
  } finally {await user.close();}
});

test("una convocatoria programada se puede reservar y abrir como encuentro compartido", async ({ browser }, info) => {
  const mod = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const user = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    const headers = { Origin: "http://127.0.0.1:4190" };
    expect((await mod.request.post("/api/auth/login", { headers, data: { username: "moderator_fixture", password: "Una clave exclusiva del fixture 123" } })).status()).toBe(200);
    await register(user, `encuentro_${info.project.name}`);
    const moderator = await mod.newPage(); await moderator.goto("/#discover");
    await moderator.getByText("Programar un encuentro", { exact: true }).click();
    const time = await moderator.evaluate((hours) => { const d = new Date(Date.now() + hours * 60 * 60_000); const pad = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }, info.project.name === 'mobile' ? 3 : 2);
    await moderator.getByLabel("Fecha y hora del encuentro").fill(time);
    await moderator.getByRole("button", { name: "Crear convocatoria" }).click();
    await expect(moderator.getByText("Convocatoria creada.", { exact: true })).toBeVisible();
    const participant = await user.newPage();
    if (info.project.name === 'mobile') await participant.setViewportSize({ width: 320, height: 720 });
    await participant.goto("/#discover");
    await expect(participant.getByText(/Lo que compartes se guarda solo en este navegador/)).toHaveCount(0);
    expect((await new AxeBuilder({ page: participant }).include(".real-plaza").withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
    await participant.screenshot({ path: info.outputPath("encuentros.png"), fullPage: true });
    const meetingCard = participant.getByRole('article').filter({hasText:'¿Y si pudieras vivir otra vida?'}).last();
    await meetingCard.getByRole("button", { name: "Reservar encuentro" }).click();
    await expect(participant.getByText("Reserva confirmada", { exact: true })).toBeVisible();
    await participant.route('**/assets/SharedRoom-*.js', route => route.abort('failed'));
    await meetingCard.getByRole("button", { name: "Entrar al encuentro" }).click();
    await expect(participant.getByRole('alert')).toContainText('No pudimos cargar el encuentro');
    await expect(participant.getByRole('alert')).toContainText('volver a entrar desde Encuentros');
    expect((await new AxeBuilder({ page: participant }).include('[role="alert"]').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
    expect(await participant.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await participant.unroute('**/assets/SharedRoom-*.js');
    await participant.getByRole('button', { name: 'Recargar página' }).focus();
    await participant.keyboard.press('Enter');
    await expect(participant).toHaveURL(/#discover$/);
    await expect(meetingCard.getByRole('button', { name: 'Entrar al encuentro' })).toBeVisible();
    await meetingCard.getByRole('button', { name: 'Entrar al encuentro' }).click();
    await participant.getByLabel(/Entiendo que esta prueba comparte/).check();
    await participant.getByRole("button", { name: "Conectar con esta sala" }).click();
    await expect(participant.getByText("Conectado al servidor", { exact: true })).toBeVisible();
    expect(await participant.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await mod.close(); await user.close(); }
});

test('al terminar un encuentro se puede solicitar una conexión', async ({browser},info) => {
 test.skip(process.env.NEXAFIA_TEST_CLOCK_SPEED !== '300', 'Requiere el reloj acelerado del fixture aislado.');
 test.setTimeout(90000);
 const mod=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 const people=await Promise.all(Array.from({length:3},()=>browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use})));
 const clockFile=process.env.NEXAFIA_TEST_CLOCK_FILE;if(!clockFile) throw Error('Falta el reloj del fixture');
 try {
  const headers={Origin:'http://127.0.0.1:4190'};
  expect((await mod.request.post('/api/auth/login',{headers,data:{username:'moderator_fixture',password:'Una clave exclusiva del fixture 123'}})).status()).toBe(200);
  const created=await mod.request.post('/api/meetings',{headers,data:{themeId:'crear',startsAt:Date.now()+24*3600_000,capacity:3}});expect(created.status()).toBe(201);
  for(let i=0;i<people.length;i++) await register(people[i],`continuidad_${info.project.name}_${i}`);
  const image=await sharp({create:{width:40,height:40,channels:3,background:'#285d4c'}}).png().toBuffer();
  for(const person of people.slice(0,2)) expect((await person.request.post('/api/account/profile/photo',{headers:{...headers,'Content-Type':'image/png','X-Photo-Declaration':'yes'},data:image})).status()).toBe(201);
  const pages=await Promise.all(people.map(c=>c.newPage()));
  for (const page of pages) page.setDefaultTimeout(7000);
  const openHistory = async (page: Page) => {
   await page.getByRole('button',{name:'Mi cuenta',exact:true}).click();
   const account = page.getByRole('dialog',{name:'Tu cuenta en Nexafia'});
   await account.getByText('Historial de mis salas',{exact:true}).click();
   await account.getByText('Seguir conversando con participantes',{exact:true}).click();
  };
  await writeFile(clockFile,String(Date.now()));
  for (const page of pages) {
   await page.goto('/#discover');
   const offering = page.getByRole('article').filter({hasText:'Ideas tan locas que podrían funcionar'}).last();
   await offering.getByRole('button',{name:'Reservar encuentro'}).click();
   await expect(offering.getByText('Reserva confirmada')).toBeVisible();
   await page.getByRole('button',{name:'Ver mi agenda',exact:true}).click();
   await expect(page).toHaveURL(/#agenda$/);
   const reservation = page.getByRole('article').filter({hasText:'Ideas tan locas que podrían funcionar'});
   await expect(reservation.getByText('Reserva confirmada')).toBeVisible();
   if (page===pages[0]) {
    const control = reservation.getByLabel(/Recordatorio de/);
    await expect(control).toHaveValue('0');
    await control.selectOption('60');
    await expect(control).toHaveValue('60');
    await page.reload();
    await expect(control).toHaveValue('60');
    await control.selectOption('0');
    await expect(control).toHaveValue('0');
   }
   await reservation.getByRole('button',{name:'Entrar al encuentro'}).click();
   await page.getByLabel(/Entiendo que esta prueba comparte/).check();
   await page.getByRole('button',{name:'Conectar con esta sala'}).click();
   await expect(page.getByText('Conectado al servidor',{exact:true})).toBeVisible();
  }
  await pages[0].getByRole('button',{name:'Iniciar encuentro compartido'}).click();
  await writeFile(clockFile,'run');
  await expect(pages[0].getByRole('heading',{name:'¿Seguimos conversando?'})).toBeVisible({timeout:30000});
  await pages[0].getByRole('button',{name:`Conectar con continuidad_${info.project.name}_1`}).click();
  await pages[0].getByLabel(/Acepto que nuestras fotos/).check();await pages[0].getByRole('button',{name:'Enviar solicitud'}).click();
  await expect(pages[0].getByText(/Solicitud enviada a/)).toBeVisible();
  const inbox=await (await people[1].request.get('/api/plaza/connections')).json();expect(inbox.connections.some((c:{status:string})=>c.status==='pending')).toBeTruthy();
  await pages[1].goto('/#connections');await pages[1].getByLabel(/Acepto que nuestras fotos/).check();await pages[1].getByRole('button',{name:'Aceptar solicitud'}).click();
  await pages[1].getByRole('button',{name:'Abrir conversación'}).click();await pages[1].getByLabel('Mensaje privado').fill('Sigamos conversando');await pages[1].getByRole('button',{name:'Enviar mensaje'}).click();
  await pages[0].goto('/#connections');await pages[0].getByRole('button',{name:'Abrir conversación'}).click();await expect(pages[0].getByText('Sigamos conversando',{exact:true})).toBeVisible();
  await pages[2].goto('/#agenda');
  await openHistory(pages[2]);
  await expect(pages[2].getByRole('region',{name:'Cuenta y reservas'}).getByRole('button',{name:`Conectar con continuidad_${info.project.name}_0`})).toBeVisible();
  await pages[2].getByRole('button',{name:`Conectar con continuidad_${info.project.name}_0`}).click();
  await pages[2].getByLabel(/Acepto que nuestras fotos/).check();
  await pages[2].getByRole('button',{name:'Enviar solicitud'}).click();
  await expect(pages[2].getByRole('alert')).toContainText('Agrega tu foto de Conexiones');
  await pages[2].getByRole('button',{name:'Ir a mi perfil'}).click();
  await pages[2].getByLabel('Elegir foto de galería').setInputFiles({name:'foto.png',mimeType:'image/png',buffer:image});
  await pages[2].getByLabel('Declaro que aparezco en esta foto.').check();
  await pages[2].getByRole('button',{name:'Guardar mi foto'}).click();
  await expect(pages[2].getByText('Tu foto quedó guardada de forma privada.')).toBeVisible();
  await pages[2].goto('/#agenda');
  await openHistory(pages[2]);
  await pages[2].getByRole('button',{name:`Conectar con continuidad_${info.project.name}_0`}).click();
  await pages[2].getByLabel(/Acepto que nuestras fotos/).check();
  await pages[2].getByRole('button',{name:'Enviar solicitud'}).click();
  await expect(pages[2].getByText(/Solicitud enviada a/)).toBeVisible();
  await pages[0].goto('/#agenda');
  await openHistory(pages[0]);
  await pages[0].getByRole('button',{name:`Conectar con continuidad_${info.project.name}_2`}).click();
  await pages[0].getByLabel(/Acepto que nuestras fotos/).check();
  await pages[0].getByRole('button',{name:'Enviar solicitud'}).click();
  await expect(pages[0].getByRole('alert')).toContainText('Ya tienes una solicitud de esta persona. Revísala en Conexiones.');
  await pages[0].getByRole('button',{name:'Ir a Conexiones'}).click();
  const incoming=pages[0].getByRole('article').filter({hasText:`continuidad_${info.project.name}_2`});
  await expect(incoming.getByText('Solicitud recibida')).toBeVisible();
  await incoming.getByLabel(/Acepto que nuestras fotos/).check();
  await incoming.getByRole('button',{name:'Aceptar solicitud'}).click();
  await expect(incoming.getByText('Conexión aceptada')).toBeVisible();
  await pages[0].goto('/#agenda');
  await openHistory(pages[0]);
  if(info.project.name==='mobile') await pages[0].setViewportSize({width:320,height:800});
  const propose=pages[0].getByText('Proponer un reencuentro grupal',{exact:true});
  await propose.focus();await pages[0].keyboard.press('Enter');
  const firstChoice=pages[0].getByLabel(`continuidad_${info.project.name}_1`,{exact:true});
  await pages[0].keyboard.press('Tab');await expect(firstChoice).toBeFocused();await pages[0].keyboard.press('Space');await expect(firstChoice).toBeChecked();
  await pages[0].keyboard.press('Tab');await expect(pages[0].getByLabel(`continuidad_${info.project.name}_2`,{exact:true})).toBeFocused();await pages[0].keyboard.press('Space');
  expect((await new AxeBuilder({page:pages[0]}).include('form.real-plaza-form:has(input[type="datetime-local"])').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  expect(await pages[0].evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await pages[0].screenshot({path:info.outputPath('propuesta-grupal.png'),fullPage:true});
  const when=new Date(Date.now()+48*3600000);const local=new Date(when.getTime()-when.getTimezoneOffset()*60000).toISOString().slice(0,16);
  await pages[0].getByLabel('Fecha y hora propuestas').fill(local);
  await pages[0].route('**/api/group-reunions',async route=>{if(route.request().method()!=='POST'){await route.continue();return;}const response=await route.fetch();expect(response.status()).toBe(201);await route.abort('failed');},{times:1});
  await pages[0].getByRole('button',{name:'Enviar propuesta'}).click();
  await expect(pages[0].getByRole('alert')).toContainText('No pudimos conectar');
  await pages[0].reload();
  await openHistory(pages[0]);
  await pages[0].getByText('Proponer un reencuentro grupal',{exact:true}).click();
  await pages[0].getByLabel(`continuidad_${info.project.name}_1`,{exact:true}).check();
  await pages[0].getByLabel(`continuidad_${info.project.name}_2`,{exact:true}).check();
  await pages[0].getByLabel('Fecha y hora propuestas').fill(local);
  await pages[0].getByRole('button',{name:'Enviar propuesta'}).click();
  await expect(pages[0].getByText(/Solicitud enviada. El reencuentro se confirma/)).toBeVisible();
  expect((await (await people[0].request.get('/api/group-reunions')).json()).reunions).toHaveLength(1);
  await pages[1].goto('/#plaza');
  await expect.poll(async()=>{const r=await people[1].request.get('/api/plaza/notifications');return (await r.json()).items.some((n:{kind:string})=>n.kind==='group_invitation');}).toBe(true);
  await pages[1].reload();
  await pages[1].getByRole('button',{name:/Notificaciones,/}).click();
  await pages[1].getByRole('button',{name:/Propuesta grupal/}).click();
  const pendingCard=pages[1].getByRole('region',{name:'Reencuentros grupales'}).getByRole('article').first();
  const accept=pendingCard.getByRole('button',{name:'Aceptar reencuentro'});await accept.focus();await pages[1].keyboard.press('Enter');
  await expect(pendingCard.getByRole('status')).toBeFocused();
  await expect(pendingCard.getByRole('status')).toContainText('Ya aceptaste. Esperando la respuesta');
  await expect(pendingCard.getByRole('status')).toHaveCSS('outline-color','rgb(164, 103, 67)');
  await pages[2].getByRole('button',{name:'Continuar en Nexafia',exact:true}).click();
  await pages[2].goto('/#discover');const lastCard=pages[2].getByRole('region',{name:'Reencuentros grupales'}).getByRole('article').first();
  const finalAccept = lastCard.getByRole('button',{name:'Aceptar reencuentro'});
  await finalAccept.press('Enter');
  await expect(lastCard.getByRole('status')).toBeFocused();
  await expect(pages[2].getByText('Reencuentro confirmado. Puedes entrar desde Próximos encuentros.')).toBeVisible();
  expect((await new AxeBuilder({page:pages[2]}).include('[aria-label="Reencuentros grupales"]').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  await pages[0].getByRole('button',{name:'Continuar en Nexafia',exact:true}).click();
  await pages[0].goto('/#discover');await expect(pages[0].getByText('Reencuentro confirmado. Puedes entrar desde Próximos encuentros.')).toBeVisible();
  const groupData=await (await people[0].request.get('/api/group-reunions')).json();
  const dateText=new Intl.DateTimeFormat('es-CL',{dateStyle:'full',timeStyle:'short',timeZone:'America/Santiago'}).format(new Date(groupData.reunions[0].startsAt));
  const groupMeeting=pages[0].getByRole('article').filter({hasText:dateText}).filter({has:pages[0].getByRole('button',{name:'Entrar al encuentro'})});
  await expect(groupMeeting.getByText('Reencuentro privado: retirar tu participación cancela el encuentro para todo el grupo.')).toBeVisible();
  const reminder=groupMeeting.getByLabel(/Recordatorio de/);await expect(reminder).toHaveValue('0');await reminder.selectOption('60');await expect(reminder).toHaveValue('60');
  await pages[0].reload();await expect(reminder).toHaveValue('60');
  await groupMeeting.screenshot({path:info.outputPath('recordatorio.png')});
  expect((await new AxeBuilder({page:pages[0]}).include('article:has(select[aria-label^="Recordatorio de"])').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  expect(await pages[0].evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await reminder.selectOption('0');await expect(reminder).toHaveValue('0');
  await reminder.selectOption('60');await expect(reminder).toHaveValue('60');
  expect((await (await people[0].request.get('/api/plaza/notifications')).json()).items.some((n:{kind:string})=>n.kind==='meeting_reminder')).toBe(false);
  await writeFile(clockFile,String(groupData.reunions[0].startsAt-30*60_000));
  for(let i=0;i<people.length;i++) expect((await people[i].request.post('/api/auth/login',{headers,data:{username:`continuidad_${info.project.name}_${i}`,password:'Una contraseña larga de prueba 123'}})).status()).toBe(200);
  expect((await (await people[0].request.get('/api/plaza/notifications')).json()).items.some((n:{kind:string})=>n.kind==='meeting_reminder')).toBe(true);
  expect((await (await people[1].request.get('/api/plaza/notifications')).json()).items.some((n:{kind:string})=>n.kind==='meeting_reminder')).toBe(false);
  await pages[0].goto('/#plaza');await pages[0].reload();
  await pages[0].getByRole('button',{name:/Notificaciones,/}).click();
  const notice=pages[0].getByRole('button',{name:/Recordatorio de encuentro/});
  await expect(notice).toContainText('Tu encuentro comienza pronto.');
  await notice.click();await expect(pages[0]).toHaveURL(/#discover/);
  const delivered=(await (await people[0].request.get('/api/plaza/notifications')).json()).items.find((n:{kind:string})=>n.kind==='meeting_reminder');
  expect(delivered.readAt).not.toBeNull();
  await writeFile(clockFile,'run');
  await pages[0].routeWebSocket('**/api/rooms/**',ws=>{const server=ws.connectToServer();server.onClose(()=>{void ws.close();});});
  await groupMeeting.getByRole('button',{name:'Entrar al encuentro'}).click();
  await pages[0].getByLabel(/Entiendo que esta prueba comparte/).check();await pages[0].getByRole('button',{name:'Conectar con esta sala'}).click();
  await expect(pages[0].getByText('Conectado al servidor',{exact:true})).toBeVisible();
  await pages[2].screenshot({path:info.outputPath('reencuentro-confirmado.png'),fullPage:true});
  pages[2].once('dialog',dialog=>void dialog.accept());
  await lastCard.getByRole('button',{name:'Retirar mi participación'}).press('Enter');
  await expect(lastCard.getByRole('status')).toBeFocused();
  await expect(pages[2].getByText('Propuesta cancelada.')).toBeVisible();
  await expect(pages[0].getByText('Conectado al servidor',{exact:true})).not.toBeVisible();
  await expect(pages[0].getByText('El reencuentro ya no está disponible.')).toBeVisible();
  await pages[0].goto('/#discover');await pages[0].reload();await expect(pages[0].getByText('Propuesta cancelada.')).toBeVisible();
  await expect.poll(async()=>{const r=await people[0].request.get('/api/plaza/notifications');return (await r.json()).items.some((n:{kind:string})=>n.kind==='group_cancelled');}).toBe(true);
 } finally {await mod.close();for(const c of people) await c.close();if(process.env.NEXAFIA_TEST_CLOCK_FILE) await rm(process.env.NEXAFIA_TEST_CLOCK_FILE,{force:true});}
});

test("recorrido integra Plaza, conexión y encuentro entre cuentas", async ({ browser }, info) => {
  test.setTimeout(60000);
  const mod = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const people = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use })));
  try {
    const headers = { Origin: "http://127.0.0.1:4190" };
    expect((await mod.request.post('/api/auth/login', { headers, data: { username: 'moderator_fixture', password: 'Una clave exclusiva del fixture 123' } })).status()).toBe(200);
    expect((await mod.request.post('/api/meetings', { headers, data: { themeId: 'crear', startsAt: Date.now() + 7200_000, capacity: 3 } })).status()).toBe(201);
    for (let i=1; i<people.length; i++) await register(people[i], `recorrido_${info.project.name}_${i}`);
    const [ana, bea, carla] = await Promise.all(people.map(context => context.newPage()));
    if(info.project.name==='mobile') await ana.setViewportSize({width:320,height:800});
    const username=`recorrido_${info.project.name}_0`;
    await ana.goto('/#plaza');
    await ana.getByRole('button',{name:'Entrar a mi cuenta',exact:true}).click();
    const access=ana.getByRole('dialog',{name:'Tu cuenta en Nexafia'});
    await access.getByRole('button',{name:'Crear cuenta',exact:true}).click();
    await access.getByLabel('Usuario',{exact:true}).fill(username);
    await access.getByLabel('Nombre en la sala',{exact:true}).fill(username);
    await access.getByLabel('Contraseña',{exact:true}).fill('Una contraseña larga de prueba 123');
    await access.getByRole('checkbox',{name:/Declaro que soy mayor de 18 años/}).check();
    await access.getByRole('button',{name:'Guardar mi cuenta',exact:true}).click();
    await expect(access.getByRole('heading',{name:'Confirma tu correo para participar.'})).toBeVisible();
    expect((await new AxeBuilder({page:ana}).include('[aria-label="Cuenta y reservas"]').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
    await confirmTestEmail(ana,username);
    await access.getByRole('button',{name:'Continuar en Nexafia',exact:true}).click();
    await expect(access).toHaveCount(0);
    const title = `Intereses compartidos ${info.project.name}`;
    await bea.goto('/#plaza');
    await bea.getByRole('button', {name:'Publicar', exact:true}).click();
    await bea.getByLabel('Título de la conversación').fill(title);
    await bea.getByLabel('Tu publicación').fill('¿Qué te gusta crear?');
    await bea.getByRole('button', { name: 'Publicar', exact: true }).click();
    await ana.goto('/#plaza');
    const post = ana.getByRole('article').filter({ hasText: title });
    await expect(post).toBeVisible({timeout:12000});
    expect((await new AxeBuilder({page:ana}).include('.real-plaza').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
    expect(await ana.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await post.getByRole('button', { name: 'Leer y responder', exact: true }).focus();await ana.keyboard.press('Enter');
    await ana.getByLabel('Tu respuesta').fill('Me gustan las ideas en grupo');
    await ana.getByRole('button', { name: 'Responder', exact: true }).click();
    await ana.getByRole('button', { name: 'Volver a La Plaza' }).click();
    await post.getByRole('button', { name: 'Seguir conversando' }).click();
    await ana.getByLabel('Mensaje de invitación').fill('Me gustaría conversar contigo');
    await ana.getByLabel(/Acepto que nuestras fotos se compartan automáticamente/).check();
    await ana.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(ana.getByText(/Solicitud enviada/)).toBeVisible();
    await bea.goto('/#connections');
    await bea.getByLabel(/Acepto que nuestras fotos se compartan automáticamente/).check();
    await bea.getByRole('button', { name: 'Aceptar solicitud' }).click();
    await bea.getByRole('button', { name: 'Abrir conversación' }).click();
    await bea.getByLabel('Mensaje privado').fill('Sigamos creando juntas');
    await bea.getByRole('button', { name: 'Enviar mensaje' }).click();
    await ana.goto('/#connections');
    await ana.getByRole('button', { name: 'Abrir conversación' }).click();
    await expect(ana.getByText('Sigamos creando juntas', { exact: true })).toBeVisible();
    expect((await new AxeBuilder({page:ana}).include('.real-plaza').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
    expect(await ana.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    for (const page of [ana,bea,carla]) {
      await page.goto('/#discover');
      const meeting=page.getByRole('article').filter({hasText:'Ideas tan locas que podrían funcionar'}).last();
      await meeting.getByRole('button',{name:'Reservar encuentro'}).click();
      await meeting.getByRole('button',{name:'Entrar al encuentro'}).click();
      await page.getByLabel(/Entiendo que esta prueba comparte/).check();
      await page.getByRole('button',{name:'Conectar con esta sala'}).click();
      await expect(page.getByText('Conectado al servidor',{exact:true})).toBeVisible();
    }
    await ana.getByRole('button',{name:'Iniciar encuentro compartido'}).click();
    await ana.getByLabel('Tu mensaje de prueba').fill('Hola desde el encuentro');
    await ana.getByRole('button',{name:'Enviar mensaje de prueba'}).click();
    await expect(carla.getByText('Hola desde el encuentro',{exact:true})).toBeVisible();
    await expect(ana.locator('.shared-connect p').filter({hasText:'Ideas tan locas que podrían funcionar'})).toBeVisible();
    await expect(ana.locator('.shared-connect')).not.toContainText('Reserva primero.');
    expect((await new AxeBuilder({page:ana}).include('.shared-lab').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
    expect(await ana.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await ana.locator('.shared-connect').screenshot({path:info.outputPath('encuentro-accesibilidad.png')});
  } finally { await mod.close(); for (const context of people) await context.close(); }
});

test("tres cuentas comparten una convocatoria programada", async ({ browser }, info) => {
  const mod = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const people = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use })));
  try {
    const headers = { Origin: "http://127.0.0.1:4190" };
    expect((await mod.request.post("/api/auth/login", { headers, data: { username: "moderator_fixture", password: "Una clave exclusiva del fixture 123" } })).status()).toBe(200);
    const meeting = await mod.request.post("/api/meetings", { headers, data: { themeId: "crear", startsAt: Date.now() + 7200_000, capacity: 3 } });
    expect(meeting.status()).toBe(201);
    for (let i = 0; i < people.length; i++) await register(people[i], `reunion_web_${info.project.name}_${i}`);
    const pages = await Promise.all(people.map((context) => context.newPage()));
    for (const page of pages) {
      await page.goto("/#discover");
      const card = page.getByRole("article").filter({ hasText: "Ideas tan locas que podrían funcionar" }).last();
      await card.getByRole("button", { name: "Reservar encuentro" }).click();
      await expect(card.getByText("Reserva confirmada")).toBeVisible();
      await page.getByRole("button", { name: "Ver mi agenda" }).click();
      await expect(page).toHaveURL(/#agenda$/);
      await page.reload();
      const reservation = page.getByRole("article").filter({ hasText: "Ideas tan locas que podrían funcionar" });
      await expect(page.getByRole("article")).toHaveCount(1);
      await expect(reservation.getByText("Reserva confirmada")).toBeVisible();
      await reservation.getByRole("button", { name: "Entrar al encuentro" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Ideas tan locas que podrían funcionar" })).toBeVisible();
      await page.getByLabel(/Entiendo que esta prueba comparte/).check(); await page.getByRole("button", { name: "Conectar con esta sala" }).click();
      await expect(page.getByText("Conectado al servidor", { exact: true })).toBeVisible();
    }
    await expect(pages[0].getByRole("button", { name: "Iniciar encuentro compartido" })).toBeEnabled();
    await pages[0].getByRole("button", { name: "Iniciar encuentro compartido" }).click();
    await pages[0].getByLabel("Tu mensaje de prueba").fill("Una conversación entre tres personas");
    await pages[0].getByRole("button", { name: "Enviar mensaje de prueba" }).click();
    await expect(pages[2].getByText("Una conversación entre tres personas", { exact: true })).toBeVisible();
  } finally { await mod.close(); for (const context of people) await context.close(); }
});

test("una cancelación muestra el motivo a la persona con reserva", async ({ browser }, info) => {
  const mod = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const user = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    const headers = { Origin: "http://127.0.0.1:4190" };
    expect((await mod.request.post("/api/auth/login", { headers, data: { username: "moderator_fixture", password: "Una clave exclusiva del fixture 123" } })).status()).toBe(200);
    await register(user, `cancelacion_${info.project.name}`);
    const created = await mod.request.post("/api/meetings", { headers, data: { themeId: "cafe", startsAt: Date.now() + (info.project.name === 'mobile' ? 5 : 4) * 3600_000, capacity: 4 } });
    const id = (await created.json()).meeting.id;
    expect((await user.request.post(`/api/reservations/${id}`, { headers })).status()).toBe(200);
    const moderator = await mod.newPage(); await moderator.goto("/#discover");
    const card = moderator.getByRole("article").filter({ hasText: "¿Y si pudieras vivir otra vida?" }).last();
    await card.getByText("Cancelar convocatoria", { exact: true }).click();
    await card.getByLabel("Motivo de cancelación").fill("La persona anfitriona no podrá asistir");
    await card.getByRole("button", { name: "Confirmar cancelación" }).click();
    const participant = await user.newPage(); await participant.goto("/#discover");
    await expect(participant.getByText(/Encuentro cancelado. La persona anfitriona no podrá asistir/)).toBeVisible();
    await expect(participant.getByRole("button", { name: "Entrar al encuentro" })).toHaveCount(0);
    await participant.getByRole("button", { name: "Quitar aviso" }).click();
    await expect(participant.getByText(/Encuentro cancelado/)).toHaveCount(0);
  } finally { await mod.close(); await user.close(); }
});

test('encuentros permite recuperar una lista que no pudo cargarse', async ({browser},info) => {
 const person=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(person,`meetings_retry_${info.project.name}`);const page=await person.newPage();
  if(info.project.name==='mobile') await page.setViewportSize({width:320,height:720});
  await page.route('**/api/activities?*',route=>route.fulfill({status:503,json:{error:'temporary'}}),{times:1});
  await page.goto('/#discover');const section=page.locator('section').filter({has:page.getByRole('heading',{name:'Próximos encuentros'})});
  await expect(section.getByRole('alert')).toContainText('No pudimos cargar los encuentros');
  await expect(section.getByText('Por ahora no hay convocatorias programadas.')).toHaveCount(0);
  expect((await new AxeBuilder({page}).include('section.real-plaza-panel').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('encuentros-error.png'),fullPage:true});
  const recovery=page.waitForResponse(r=>r.url().includes('/api/activities?')&&r.status()===200);
  await section.getByRole('button',{name:'Reintentar'}).focus();await page.keyboard.press('Enter');await recovery;
  await expect(section.getByRole('alert')).toHaveCount(0);
  await expect(section.getByText('Cargando encuentros…')).toHaveCount(0);
 } finally {await person.close();}
});

test('encuentros descarta un fallo anterior tras actualizar la lista', async ({browser},info) => {
 const person=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 let release!:()=>void;const pending=new Promise<void>(resolve=>{release=resolve;});
 try {
  await register(person,`meetings_race_${info.project.name}`);const page=await person.newPage();let calls=0;
  await page.route('**/api/activities?*',async route=>{calls++;if(calls===1){await pending;await route.fulfill({status:503,json:{error:'temporary'}});}else await route.continue();});
  await page.goto('/#discover');await expect.poll(()=>calls).toBe(1);
  const section=page.locator('section').filter({has:page.getByRole('heading',{name:'Próximos encuentros'})});
  await expect.poll(()=>calls,{timeout:12000}).toBeGreaterThan(1);
  await expect(section.getByText('Cargando encuentros…')).toHaveCount(0);
  const response=page.waitForResponse(r=>r.url().includes('/api/activities?')&&r.status()===503);release();await response;
  await page.waitForTimeout(150);await expect(section.getByRole('alert')).toHaveCount(0);
 } finally {release();await person.close();}
});

test('reencuentros permite reintentar una carga fallida sin mostrar una bandeja vacía falsa', async ({browser},info) => {
 const person=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(person,`reunion_retry_${info.project.name}`);
  const page=await person.newPage();if(info.project.name==='mobile') await page.setViewportSize({width:320,height:720});
  await page.route('**/api/group-reunions',route=>route.fulfill({status:503,json:{error:'temporary'}}),{times:1});
  await page.goto('/#discover');const section=page.getByRole('region',{name:'Reencuentros grupales'});
  await expect(section.getByRole('alert')).toContainText('No pudimos cargar las propuestas');
  await expect(section.getByText('Aún no tienes propuestas.')).toHaveCount(0);
  expect((await new AxeBuilder({page}).include('[aria-label="Reencuentros grupales"]').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('reencuentros-error.png'),fullPage:true});
  await section.getByRole('button',{name:'Reintentar'}).focus();await page.keyboard.press('Enter');
  await expect(section.getByText('Aún no tienes propuestas.')).toBeVisible();await expect(section.getByRole('alert')).toHaveCount(0);
 } finally {await person.close();}
});

test('reencuentros ignora una respuesta antigua después de recuperar la lista', async ({browser},info) => {
 const person=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 let release!:()=>void;const pending=new Promise<void>(resolve=>{release=resolve;});
 try {
  await register(person,`reunion_race_${info.project.name}`);const page=await person.newPage();let calls=0;
  await page.route('**/api/group-reunions',async route=>{calls++;if(calls===1){await pending;await route.fulfill({status:503,json:{error:'temporary'}});}else await route.continue();});
  await page.goto('/#discover');await expect.poll(()=>calls).toBe(1);
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  const section=page.getByRole('region',{name:'Reencuentros grupales'});await expect(section.getByText('Aún no tienes propuestas.')).toBeVisible();
  const response=page.waitForResponse(r=>r.url().endsWith('/api/group-reunions')&&r.status()===503);release();await response;
  await page.waitForTimeout(150);await expect(section.getByRole('alert')).toHaveCount(0);
 } finally {release();await person.close();}
});

test('reencuentros no restaura una propuesta desde una respuesta antigua', async ({browser},info) => {
 const person=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 let release!:()=>void;const pending=new Promise<void>(resolve=>{release=resolve;});
 try {
  await register(person,`reunion_old_${info.project.name}`);const page=await person.newPage();let calls=0;
  await page.route('**/api/group-reunions',async route=>{calls++;if(calls===1){await pending;await route.fulfill({status:200,headers:{'X-Test-Stale':'yes'},json:{reunions:[{id:'old',organizer:'other',startsAt:Date.now()+3600000,status:'pending',members:[],responses:{}}]}});}else await route.continue();});
  await page.goto('/#discover');await expect.poll(()=>calls).toBe(1);
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  const section=page.getByRole('region',{name:'Reencuentros grupales'});await expect(section.getByText('Aún no tienes propuestas.')).toBeVisible();
  const response=page.waitForResponse(r=>r.url().endsWith('/api/group-reunions')&&r.headers()['x-test-stale']==='yes');release();await response;
  await page.waitForTimeout(150);await expect(section.getByRole('heading',{name:'Propuesta de reencuentro'})).toHaveCount(0);
 } finally {release();await person.close();}
});

test('la bandeja distingue carga, error y recuperación de avisos', async ({browser},info) => {
 const person=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 let release!:()=>void; const pending=new Promise<void>(resolve=>{release=resolve;});
 try {
  await register(person,`notice_load_${info.project.name}`);
  const page=await person.newPage();if(info.project.name==='mobile') await page.setViewportSize({width:320,height:720});let calls=0;
  await page.route('**/api/plaza/notifications',async route=>{calls++;if(calls===1){await pending;await route.fulfill({status:503,json:{error:'temporary'}});}else await route.continue();});
  await page.goto('/#plaza');await page.getByRole('button',{name:/Notificaciones,/}).click();
  const dialog=page.getByRole('dialog',{name:'Notificaciones'});
  await expect(dialog.getByText('Cargando notificaciones…')).toBeVisible();
  await expect(page.locator('button[aria-label="Notificaciones, cargando avisos"]')).toBeAttached();
  await expect(dialog.getByText('Aún no tienes avisos.')).toHaveCount(0);
  release();await expect(dialog.getByRole('alert')).toContainText('No pudimos actualizar las notificaciones.');
  await expect(page.locator('button[aria-label="Notificaciones, avisos no disponibles"]')).toBeAttached();
  await expect(dialog.getByText('Aún no tienes avisos.')).toHaveCount(0);
  expect((await new AxeBuilder({page}).include('.notice-center').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('avisos-error.png'),fullPage:true});
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await expect(dialog.getByText('Aún no tienes avisos.')).toBeVisible();await expect(dialog.getByRole('alert')).toHaveCount(0);
 } finally {release();await person.close();}
});

test('al cambiar de cuenta no se conserva el error anterior de avisos', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 let release!:()=>void;const pending=new Promise<void>(resolve=>{release=resolve;});
 try {
  const nameA=`notice_switch_a_${info.project.name}`,nameB=`notice_switch_b_${info.project.name}`;
  await register(a,nameA);await register(b,nameB);
  const page=await a.newPage();let calls=0;
  await page.route('**/api/plaza/notifications',async route=>{calls++;if(calls===1) await route.fulfill({status:503,json:{error:'temporary'}});else {await pending;await route.continue();}});
  await page.goto('/#shared');await page.getByRole('button',{name:/Notificaciones,/}).click();
  await expect(page.getByRole('dialog',{name:'Notificaciones'}).getByRole('alert')).toContainText('No pudimos actualizar');
  await page.getByRole('button',{name:'Cerrar ventana',exact:true}).click();
  await page.getByRole('button',{name:'Cerrar sesión',exact:true}).click();
  await page.getByLabel('Usuario',{exact:true}).fill(nameB);
  await page.getByLabel('Contraseña',{exact:true}).fill('Una contraseña larga de prueba 123');
  await page.getByRole('button',{name:'Entrar a mi cuenta',exact:true}).click();
  await expect.poll(()=>calls).toBeGreaterThan(1);
  await page.getByRole('button',{name:/Notificaciones,/}).click();
  const dialog=page.getByRole('dialog',{name:'Notificaciones'});
  await expect(dialog.getByText('Cargando notificaciones…')).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  release();await expect(dialog.getByText('Aún no tienes avisos.')).toBeVisible();
 } finally {release();await a.close();await b.close();}
});

test('un error atrasado no reemplaza avisos recuperados', async ({browser},info) => {
 const person=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 let release!:()=>void; const pending=new Promise<void>(resolve=>{release=resolve;});
 try {
  await register(person,`notice_race_${info.project.name}`);
  const page=await person.newPage();let calls=0;
  await page.route('**/api/plaza/notifications',async route=>{calls++;if(calls===1){await pending;await route.fulfill({status:503,json:{error:'temporary'}});}else await route.continue();});
  await page.goto('/#plaza');await expect.poll(()=>calls).toBe(1);
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(()=>calls).toBeGreaterThan(1);
  await page.getByRole('button',{name:/Notificaciones,/}).click();
  const dialog=page.getByRole('dialog',{name:'Notificaciones'});await expect(dialog.getByText('Aún no tienes avisos.')).toBeVisible();
  const response=page.waitForResponse(r=>r.url().endsWith('/api/plaza/notifications')&&r.status()===503);release();await response;
  await page.waitForTimeout(150);await expect(dialog.getByRole('alert')).toHaveCount(0);
 } finally {release();await person.close();}
});

test("la campana abre solicitudes y aceptaciones de conexión", async ({browser},info) => {
 const a=await browser.newContext({baseURL:"http://127.0.0.1:4190",...info.project.use});
 const b=await browser.newContext({baseURL:"http://127.0.0.1:4190",...info.project.use});
 try {
  await register(a,`conn_notice_a_${info.project.name}`); await register(b,`conn_notice_b_${info.project.name}`);
  const headers={Origin:"http://127.0.0.1:4190"};
  const created=await a.request.post('/api/plaza/posts',{headers,data:{topic:'cultura',title:`Aviso conexión ${info.project.name}`,body:'Hola'}});
  const {post}=await created.json();
  const invite=await b.request.post('/api/plaza/invitations',{headers,data:{kind:'post',contentId:post.id,note:'Conversemos'}}); expect(invite.status()).toBe(201);
  const pa=await a.newPage(); await pa.goto('/#plaza');
  await pa.getByRole('button',{name:/Notificaciones, 1 aviso sin leer/}).click();
  await pa.getByRole('button',{name:/Nueva solicitud/}).click();
  await expect(pa.getByText('Solicitud recibida')).toBeVisible();
  await pa.getByLabel(/Acepto que nuestras fotos se compartan automáticamente/).check();
  await pa.getByRole('button',{name:'Aceptar solicitud'}).click();
  const pb=await b.newPage();
  await pb.route('**/api/plaza/connections', route => route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({connections:[]})}));
  await pb.goto('/#plaza');
  await pb.getByRole('button',{name:/Notificaciones, 1 aviso sin leer/}).click();
  await pb.getByRole('button',{name:/Solicitud aceptada/}).click();
  await expect(pb.getByRole('heading',{name:/Conversación con conn_notice_a_/})).toBeVisible();
  await expect(pb.getByRole('heading',{name:/Conversación con conn_notice_a_/})).toBeVisible({timeout:6000});
  await pb.waitForTimeout(4500);
  await expect(pb.getByRole('heading',{name:/Conversación con conn_notice_a_/})).toBeVisible();
 } finally {await a.close();await b.close();}
});

test('silenciar y reactivar desde conversaciones sin aviso previo', async ({browser},info) => {
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use}); const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`mute_ui_a_${info.project.name}`); await register(b,`mute_ui_b_${info.project.name}`); const headers={Origin:'http://127.0.0.1:4190'};
  const {post}=await (await a.request.post('/api/plaza/posts',{headers,data:{topic:'cultura',title:`Control avisos ${info.project.name}`,body:'Hola'}})).json();
  const page=await a.newPage(); await page.goto('/#plaza'); await page.getByRole('article').filter({hasText:`Control avisos ${info.project.name}`}).getByRole('button',{name:'Leer y responder'}).click();
  await page.getByRole('button',{name:'Silenciar avisos de esta conversación'}).click();
  expect((await b.request.post(`/api/plaza/posts/${post.id}/replies`,{headers,data:{body:'Respuesta sin aviso'}})).status()).toBe(201);
  expect((await (await a.request.get('/api/plaza/notifications')).json()).items.filter((x:any)=>x.kind==='reply')).toHaveLength(0);
  await page.getByRole('button',{name:'Reactivar avisos de esta conversación'}).click();
  expect((await b.request.post(`/api/plaza/posts/${post.id}/replies`,{headers,data:{body:'Respuesta con aviso'}})).status()).toBe(201);
  expect((await (await a.request.get('/api/plaza/notifications')).json()).items.filter((x:any)=>x.kind==='reply')).toHaveLength(1);
  const {invitation}=await (await b.request.post('/api/plaza/invitations',{headers,data:{kind:'post',contentId:post.id,note:''}})).json();
  await a.request.post(`/api/plaza/invitations/${invitation.id}/decision`,{headers,data:{action:'accept'}});
  await page.goto('/#connections'); await page.getByRole('button',{name:'Abrir conversación'}).click();
  await page.getByRole('button',{name:'Silenciar avisos de esta conversación'}).click();
  await b.request.post(`/api/plaza/connections/${invitation.id}/messages`,{headers,data:{clientId:'mute-before-0001',body:'Mensaje sin aviso'}});
  expect((await (await a.request.get('/api/plaza/notifications')).json()).items.filter((x:any)=>x.kind==='message')).toHaveLength(0);
  await page.reload(); await page.getByRole('button',{name:'Abrir conversación'}).click(); await expect(page.getByRole('button',{name:'Reactivar avisos de esta conversación'})).toBeVisible();
  await page.getByRole('button',{name:'Reactivar avisos de esta conversación'}).click();
  await b.request.post(`/api/plaza/connections/${invitation.id}/messages`,{headers,data:{clientId:'mute-after-0002',body:'Mensaje con aviso'}});
  expect((await (await a.request.get('/api/plaza/notifications')).json()).items.filter((x:any)=>x.kind==='message')).toHaveLength(1);
 } finally {await a.close();await b.close();}
});

test("la campana muestra respuestas reales y permite silenciar", async ({ browser }, info) => {
  const a = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  const b = await browser.newContext({ baseURL: "http://127.0.0.1:4190", ...info.project.use });
  try {
    await register(a, `bell_a_${info.project.name}`); await register(b, `bell_b_${info.project.name}`);
    const headers = { Origin: "http://127.0.0.1:4190" };
    const created = await a.request.post("/api/plaza/posts", { headers, data: { topic: "cultura", title: `Aviso ${info.project.name}`, body: "Hola" } });
    const { post } = await created.json();
    expect((await b.request.post(`/api/plaza/posts/${post.id}/replies`, { headers, data: { body: "Una respuesta" } })).status()).toBe(201);
    const page = await a.newPage(); await page.goto('/#plaza');
    await page.getByLabel('Filtrar conversaciones por tema').selectOption('anime');
    await expect(page.getByRole('article').filter({hasText:`Aviso ${info.project.name}`})).toHaveCount(0);
    const bell = page.getByRole('button', { name: /Notificaciones, 1 aviso sin leer/ }); await expect(bell).toBeVisible(); await bell.click();
    await expect(page.getByText('Nueva respuesta', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Marcar todos como leídos' }).click();
    await expect(page.getByRole('button', { name: /Notificaciones, sin avisos sin leer/ })).toBeVisible();
    await page.getByRole('button', { name: /Silenciar/ }).click();
    await expect(page.getByRole('button', { name: /Reactivar/ })).toBeVisible();
    await page.getByRole('button', { name: /Nueva respuesta/ }).click();
    await expect(page.getByRole('heading', { name: `Aviso ${info.project.name}` })).toBeVisible();
    await expect(page.getByText('Una respuesta', { exact: true })).toBeVisible();
  } finally { await a.close(); await b.close(); }
});

test("La Plaza comparte imágenes y stickers entre cuentas", async ({browser}, info) => {
 const a=await browser.newContext({baseURL:"http://127.0.0.1:4190",...info.project.use});
 const b=await browser.newContext({baseURL:"http://127.0.0.1:4190",...info.project.use});
 try {
  await register(a,`media_a_${info.project.name}`); await register(b,`media_b_${info.project.name}`);
  const pa=await a.newPage(); await pa.goto('/#plaza');
  await pa.getByRole('button', {name:'Publicar', exact:true}).click();
  await pa.getByLabel('Título de la conversación').fill(`Imágenes ${info.project.name}`);
  await pa.getByLabel('Tu publicación').fill('Una foto para compartir'); await pa.getByRole('button',{name:'Publicar',exact:true}).click();
  const card=pa.getByRole('article').filter({hasText:`Imágenes ${info.project.name}`}); await card.getByRole('button',{name:'Agregar imagen'}).click();
  const sharp=(await import('sharp')).default; const buffer=await sharp({create:{width:100,height:100,channels:3,background:'#285d4c'}}).png().toBuffer();
  await pa.locator('input[type=file]').setInputFiles({name:'foto.png',mimeType:'image/png',buffer});
  await pa.getByRole('button',{name:'Compartir imagen',exact:true}).click();
  await expect(card.getByRole('button',{name:'Ampliar imagen compartida'})).toBeVisible();
  const pb=await b.newPage(); await pb.goto('/#plaza'); const other=pb.getByRole('article').filter({hasText:`Imágenes ${info.project.name}`});
  await expect(other.getByRole('button',{name:'Ampliar imagen compartida'})).toBeVisible();
  await other.getByRole('button',{name:'Leer y responder'}).click(); await pb.getByRole('button',{name:'Enviar sticker'}).click();
  await pb.getByRole('button',{name:'Seleccionar sticker: Moka: Saludando'}).click(); await pb.getByRole('button',{name:'Enviar sticker',exact:true}).last().click();
  await expect(pb.getByAltText('Sticker: Moka: Saludando')).toBeVisible();
  await pa.reload(); await pa.getByRole('article').filter({hasText:`Imágenes ${info.project.name}`}).getByRole('button',{name:'Leer y responder'}).click();
  await expect(pa.getByAltText('Sticker: Moka: Saludando')).toBeVisible();
 } finally {await a.close(); await b.close();}
});

test("Conexiones comparte stickers e imágenes en el chat aceptado", async ({browser},info)=>{
 const a=await browser.newContext({baseURL:"http://127.0.0.1:4190",...info.project.use}); const b=await browser.newContext({baseURL:"http://127.0.0.1:4190",...info.project.use});
 try {
  await register(a,`pm_a_${info.project.name}`); await register(b,`pm_b_${info.project.name}`);
  const headers={Origin:"http://127.0.0.1:4190"};
  const p=await (await a.request.post('/api/plaza/posts',{headers,data:{topic:'crear',title:'Conexión imagen',body:'Hola'}})).json();
  const invite=await (await b.request.post('/api/plaza/invitations',{headers,data:{kind:'post',contentId:p.post.id,note:''}})).json();
  await a.request.post(`/api/plaza/invitations/${invite.invitation.id}/decision`,{headers,data:{action:'accept'}});
  const pa=await a.newPage(); await pa.goto('/#connections');
  const person=pa.getByRole('article').filter({hasText:`pm_b_${info.project.name}`}); await person.getByRole('button',{name:'Abrir conversación'}).click();
  await pa.getByLabel('Mensaje privado').fill('Para ti'); await pa.getByRole('button',{name:'Enviar mensaje',exact:true}).click();
  const msg=pa.getByRole('article').filter({hasText:'Para ti'}); await msg.getByRole('button',{name:'Agregar imagen'}).click();
  const sharp=(await import('sharp')).default; const buffer=await sharp({create:{width:80,height:80,channels:3,background:'#285d4c'}}).png().toBuffer();
  await pa.locator('input[type=file]').setInputFiles({name:'foto.png',mimeType:'image/png',buffer}); await pa.getByRole('button',{name:'Compartir imagen',exact:true}).click();
  await expect(msg.getByRole('button',{name:'Ampliar imagen compartida'})).toBeVisible();
  await pa.getByRole('button',{name:'Enviar sticker',exact:true}).click(); await pa.getByRole('button',{name:'Seleccionar sticker: Moka: Saludando'}).click(); await pa.getByRole('button',{name:'Enviar sticker',exact:true}).last().click();
  const pb=await b.newPage(); await pb.goto('/#connections'); await pb.getByRole('article').filter({hasText:`pm_a_${info.project.name}`}).getByRole('button',{name:'Abrir conversación'}).click();
  await expect(pb.getByRole('button',{name:'Ampliar imagen compartida'})).toBeVisible(); await expect(pb.getByAltText('Sticker: Moka: Saludando')).toBeVisible();
 } finally {await a.close();await b.close();}
});

test('La Plaza responde a un comentario con cita y acciones compactas', async ({browser},info)=>{
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use}); const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {
  await register(a,`quote_a_${info.project.name}`); await register(b,`quote_b_${info.project.name}`); const h={Origin:'http://127.0.0.1:4190'};
  const p=await (await a.request.post('/api/plaza/posts',{headers:h,data:{topic:'cultura',title:`Cita ${info.project.name}`,body:'Hola'}})).json();
  await b.request.post(`/api/plaza/posts/${p.post.id}/replies`,{headers:h,data:{body:'Me encanta caminar'}});
  const page=await a.newPage();await page.goto('/#plaza');await page.getByRole('article').filter({hasText:`Cita ${info.project.name}`}).getByRole('button',{name:'Leer y responder'}).click();
  await page.getByRole('article').filter({hasText:'Me encanta caminar'}).getByRole('button',{name:'Responder a este comentario'}).click();
  await expect(page.getByRole('group',{name:`Respondiendo a quote_b_${info.project.name}`})).toBeVisible();
  await page.getByLabel('Tu respuesta').fill('Vamos al parque');await page.getByRole('button',{name:'Responder',exact:true}).click();
  const answer=page.getByRole('article').filter({hasText:'Vamos al parque'});await expect(answer.getByRole('button',{name:`Ver mensaje original de quote_b_${info.project.name}`})).toBeVisible();
  await expect(page.getByRole('button',{name:'Adjuntar imagen'})).toBeVisible();await expect(page.getByRole('button',{name:'Enviar sticker',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('respuesta-citada.png'),fullPage:true});
 } finally {await a.close();await b.close();}
});

test('adjuntar imagen desde el compositor crea una respuesta visible',async ({browser},info)=>{
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {await register(a,`compose_a_${info.project.name}`);await register(b,`compose_b_${info.project.name}`);const h={Origin:'http://127.0.0.1:4190'};
 const p=await (await a.request.post('/api/plaza/posts',{headers:h,data:{topic:'cultura',title:`Foto directa ${info.project.name}`,body:'Hola'}})).json();
 const pa=await a.newPage();await pa.goto('/#plaza');await pa.getByRole('article').filter({hasText:`Foto directa ${info.project.name}`}).getByRole('button',{name:'Leer y responder'}).click();
 await pa.getByRole('button',{name:'Adjuntar imagen'}).click();const sharp=(await import('sharp')).default;const buffer=await sharp({create:{width:80,height:80,channels:3,background:'#285d4c'}}).png().toBuffer();
 await pa.locator('input[type=file]').setInputFiles({name:'foto.png',mimeType:'image/png',buffer});await pa.getByRole('button',{name:'Compartir imagen',exact:true}).click();
 await expect(pa.getByRole('button',{name:'Ampliar imagen compartida'})).toBeVisible();
 const replies=await (await b.request.get(`/api/plaza/posts/${p.post.id}/replies`)).json();expect(replies.replies[0].imageId).toBeTruthy();
 } finally {await a.close();await b.close();}
});

test('adjuntar imagen desde Conexiones envía un mensaje a la otra cuenta',async ({browser},info)=>{
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {await register(a,`direct_a_${info.project.name}`);await register(b,`direct_b_${info.project.name}`);const h={Origin:'http://127.0.0.1:4190'};
 const post=await (await a.request.post('/api/plaza/posts',{headers:h,data:{topic:'crear',title:'Directo',body:'Hola'}})).json();const inv=await (await b.request.post('/api/plaza/invitations',{headers:h,data:{kind:'post',contentId:post.post.id,note:''}})).json();await a.request.post(`/api/plaza/invitations/${inv.invitation.id}/decision`,{headers:h,data:{action:'accept'}});
 const pa=await a.newPage();await pa.goto('/#connections');await pa.getByRole('article').filter({hasText:`direct_b_${info.project.name}`}).getByRole('button',{name:'Abrir conversación'}).click();await pa.getByRole('button',{name:'Adjuntar imagen'}).click();
 const sharp=(await import('sharp')).default;const buffer=await sharp({create:{width:80,height:80,channels:3,background:'#285d4c'}}).png().toBuffer();await pa.locator('input[type=file]').setInputFiles({name:'foto.png',mimeType:'image/png',buffer});await pa.getByRole('button',{name:'Compartir imagen',exact:true}).click();await expect(pa.getByRole('button',{name:'Ampliar imagen compartida'})).toBeVisible();
 const messages=await (await b.request.get(`/api/plaza/connections/${inv.invitation.id}/messages`)).json();expect(messages.messages[0].imageId).toBeTruthy();
 } finally {await a.close();await b.close();}
});

test('Conexiones responde a un mensaje y conserva la cita',async ({browser},info)=>{
 const a=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});const b=await browser.newContext({baseURL:'http://127.0.0.1:4190',...info.project.use});
 try {await register(a,`cq_a_${info.project.name}`);await register(b,`cq_b_${info.project.name}`);const h={Origin:'http://127.0.0.1:4190'};
 const post=await (await a.request.post('/api/plaza/posts',{headers:h,data:{topic:'crear',title:'Cita privada',body:'Hola'}})).json();const inv=await (await b.request.post('/api/plaza/invitations',{headers:h,data:{kind:'post',contentId:post.post.id,note:''}})).json();const id=inv.invitation.id;await a.request.post(`/api/plaza/invitations/${id}/decision`,{headers:h,data:{action:'accept'}});
 await b.request.post(`/api/plaza/connections/${id}/messages`,{headers:h,data:{clientId:'cita-original-01',body:'Me encanta leer'}});
 const page=await a.newPage();await page.goto('/#connections');await page.getByRole('article').filter({hasText:`cq_b_${info.project.name}`}).getByRole('button',{name:'Abrir conversación'}).click();
 await page.getByRole('article').filter({hasText:'Me encanta leer'}).getByRole('button',{name:'Responder a este mensaje'}).click();await expect(page.getByRole('group',{name:`Respondiendo a cq_b_${info.project.name}`})).toBeVisible();
 await page.getByLabel('Mensaje privado').fill('Yo también');await page.getByRole('button',{name:'Enviar mensaje',exact:true}).click();
 await expect(page.getByRole('article').filter({hasText:'Yo también'}).getByRole('button',{name:`Ver mensaje original de cq_b_${info.project.name}`})).toBeVisible();
 const messages=await (await b.request.get(`/api/plaza/connections/${id}/messages`)).json();expect(messages.messages[1].replyTo).toBe(messages.messages[0].id);
 } finally {await a.close();await b.close();}
});
