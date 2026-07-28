const $ = selector => document.querySelector(selector);
const lines = value => value.split('\n').map(item => item.trim()).filter(Boolean);
const lower = value => value.toLowerCase();
let myRecipes = [];

function category(text) {
  const value = lower(text);
  if (/pasta|penne|linguine|spaghetti|orzo|ravioli/.test(value)) return 'Pasta';
  if (/noodle|ramen|udon|soba/.test(value)) return 'Noodles';
  if (/rice|risotto|pilaf|biryani/.test(value)) return 'Rice dishes';
  if (/curry|masala|dal/.test(value)) return 'Curry';
  if (/taco|tortilla|fajita|quesadilla/.test(value)) return 'Tacos';
  return 'Anything';
}
function findSection(text, headings, stopAtNumberedStep = false) {
  const rows = lines(text); const start = rows.findIndex(row => headings.some(heading => lower(row).replace(/[:*]/g, '').includes(heading)));
  if (start < 0) return [];
  const result = [];
  for (const row of rows.slice(start + 1)) {
    if (/^(method|instructions|directions|preparation|ingredients|what you need|steps?)\b/i.test(row) || (stopAtNumberedStep && /^\d+[.)]\s+/.test(row))) break;
    if (row) result.push(row.replace(/^[-•*]\s+/, '').trim());
  }
  return result;
}
function ingredientLines(text) {
  const labelled = findSection(text, ['ingredients', 'what you need'], true);
  if (labelled.length) return labelled;
  return lines(text).filter(row => {
    const value = lower(row);
    if (/^(for the|for |ingredients?|method|instructions?|directions?|steps?)[ :]/.test(value)) return false;
    return /(^\d|\b(cup|tbsp|tablespoon|tsp|teaspoon|clove|gram|g\b|ml|oz|pound)\b|to taste|for garnish|salt|pepper|olive oil|cheese|butter|cream)/.test(value);
  }).map(row => row.replace(/^[-•*]\s+/, '').trim());
}
function numberedSteps(text) {
  return lines(text).filter(row => /^\d+[.)]\s+/.test(row)).map(row => row.replace(/^\d+[.)]\s+/, '').trim());
}
function parseCaption(caption) {
  const rows = lines(caption).filter(row => !row.startsWith('#') && !/^https?:/i.test(row));
  const name = rows.find(row => row.length > 3 && !/^(ingredients|method|instructions|recipe|serves)/i.test(row))?.replace(/[✨🍝🥗🌮🥘]+/g, '').trim() || 'Untitled recipe';
  const ingredients = ingredientLines(caption);
  const foundMethod = findSection(caption, ['method', 'instructions', 'directions', 'preparation', 'steps']);
  const method = foundMethod.length ? foundMethod : (numberedSteps(caption).length ? numberedSteps(caption) : ['Open the source post for the full method.']);
  const minutes = Number(caption.match(/(?:ready in|cook(?:ing)? time|prep time|in)\s*(\d{1,3})\s*(?:min|minutes)/i)?.[1] || caption.match(/(\d{1,3})\s*(?:min|minutes)/i)?.[1] || 30);
  const narrative = rows.filter(row => !/^(-|for the|for |ingredients?|method|instructions?|directions?|steps?)/i.test(row) && !/(^\d|\b(cup|tbsp|tablespoon|tsp|teaspoon|clove|gram|g\b|ml|oz|pound)\b|to taste|for garnish|salt|pepper|olive oil|cheese|butter|cream)/i.test(row)).slice(1, 3).join(' ');
  return { name, ingredients, method, minutes, dish: category(caption), description: narrative.slice(0, 220) || `An Instagram-inspired ${category(caption).toLowerCase()} recipe for two.` };
}
function warningValues(text) {
  const value = lower(text); return [
    [/wheat|flour|pasta|noodle|bread|couscous|soy sauce|tortilla|wrap/, 'may contain gluten'],
    [/milk|cream|cheese|butter|yoghurt|yogurt|feta|paneer/, 'may contain lactose'],
    [/peanut|cashew|almond|walnut|pecan|pistachio|hazelnut|macadamia|brazil nut|pine nut/, 'may contain nuts']
  ].filter(([pattern]) => pattern.test(value)).map(([, warning]) => warning);
}
function meta(document, selectors) {
  for (const selector of selectors) {
    const value = document.querySelector(selector)?.getAttribute('content')?.trim();
    if (value) return value;
  }
  return null;
}
function absoluteUrl(value, baseUrl) {
  if (!value) return null;
  try { return new URL(value, baseUrl).href; } catch { return null; }
}
function extractLinkMetadata(html, sourceUrl) {
  if (!html?.trim()) return { title: null, description: null, image_url: null, site_name: null };
  const document = new DOMParser().parseFromString(html, 'text/html');
  const title = meta(document, ['meta[property="og:title"]', 'meta[name="twitter:title"]']) || document.querySelector('title')?.textContent?.trim() || null;
  const description = meta(document, ['meta[property="og:description"]', 'meta[name="twitter:description"]', 'meta[name="description"]']);
  const image = meta(document, ['meta[property="og:image"]', 'meta[name="twitter:image"]']) || document.querySelector('img[src]')?.getAttribute('src') || null;
  const siteName = meta(document, ['meta[property="og:site_name"]']) || (() => { try { return new URL(sourceUrl).hostname.replace(/^www\./, ''); } catch { return null; } })();
  return { title, description, image_url: absoluteUrl(image, sourceUrl), site_name: siteName };
}
async function fetchLinkPreview(url) {
  try {
    await window.ensureNomnomUser();
    const { data, error } = await window.nomnomDb.functions.invoke('link-preview', { body: { url } });
    if (!error && data && (data.title || data.description || data.image_url)) return data;
  } catch (error) { console.info('Server link preview unavailable', error); }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'text/html' } });
    if (!response.ok) throw new Error(`Preview request failed (${response.status})`);
    return extractLinkMetadata(await response.text(), url);
  } finally { clearTimeout(timeout); }
}
function renderLinkPreview(preview) {
  const block = $('#link-preview');
  const hasImage = Boolean(preview?.image_url);
  $('#preview-image-url').value = preview?.image_url || '';
  if (!preview || (!preview.title && !preview.description && !hasImage)) { block.hidden = true; return; }
  $('#link-preview-site').textContent = preview.site_name || 'Link preview';
  $('#link-preview-title').textContent = preview.title || 'Link preview found';
  $('#link-preview-description').textContent = preview.description || 'Recipe link metadata';
  $('#link-preview-image').src = preview.image_url || '';
  $('#link-preview-image').hidden = !hasImage;
  block.hidden = false;
}
$('#quick-import-form').addEventListener('submit', async event => {
  event.preventDefault(); const submit = event.currentTarget.querySelector('button[type="submit"]');
  const sourceUrl = $('#recipe-source-url').value.trim();
  submit.disabled = true; submit.innerHTML = 'Loading link preview…';
  let preview = null;
  try { preview = await fetchLinkPreview(sourceUrl); } catch (error) { console.info('Link preview unavailable', error); }
  const parsed = parseCaption($('#recipe-caption').value);
  if (preview?.title && (/^untitled recipe$/i.test(parsed.name) || parsed.name.length < 4)) parsed.name = preview.title;
  if (preview?.description && /^An Instagram-inspired/.test(parsed.description)) parsed.description = preview.description.slice(0, 220);
  $('#preview-name').value = parsed.name; $('#preview-dish').value = parsed.dish; $('#preview-minutes').value = parsed.minutes;
  $('#preview-description').value = parsed.description; $('#preview-ingredients').value = parsed.ingredients.join('\n'); $('#preview-method').value = parsed.method.join('\n');
  document.querySelectorAll('fieldset input').forEach(input => { input.checked = warningValues($('#recipe-caption').value).includes(input.value); });
  renderLinkPreview(preview);
  $('#preview-note').textContent = preview?.image_url ? 'Image and text were loaded from the post’s link metadata.' : 'This site did not allow a browser link preview. NomNom will use a matching food image by category.';
  $('#recipe-preview').hidden = false; $('#recipe-preview').scrollIntoView({ behavior: 'smooth', block: 'start' });
  submit.disabled = false; submit.innerHTML = 'Create recipe preview <b>→</b>';
});
$('#publish-recipe').addEventListener('click', async () => {
  const status = $('#form-status'); status.textContent = 'Publishing…';
  try {
    await window.ensureNomnomUser();
    const warnings = [...document.querySelectorAll('fieldset input:checked')].map(input => input.value);
    const { error } = await window.nomnomDb.rpc('add_manual_recipe', {
      access_code: $('#access-code').value, recipe_name: $('#preview-name').value.trim(), recipe_dish: $('#preview-dish').value,
      recipe_minutes: Number($('#preview-minutes').value), recipe_description: $('#preview-description').value.trim(), recipe_image_url: $('#preview-image-url').value.trim(),
      recipe_source_url: $('#recipe-source-url').value.trim(), recipe_ingredients: lines($('#preview-ingredients').value), recipe_method: lines($('#preview-method').value), recipe_warnings: warnings
    });
    if (error) throw error;
    status.textContent = 'Recipe published. It is now available in new dinner sessions.'; await loadMyRecipes();
  } catch (error) {
    console.error(error);
    const message = error?.message || '';
    status.textContent = message === 'Invalid importer code' ? 'The importer code is not correct.'
      : message === 'Importer code is not configured' ? 'Set an importer code once in Supabase before publishing recipes.'
      : message === 'Authentication required' ? 'Please reload the page and try again.'
      : message.includes('add_manual_recipe') ? 'The recipe-import SQL setup has not been run in Supabase yet.'
      : `Recipe could not be published: ${message || 'unknown error'}`;
  }
});
async function loadMyRecipes() {
  try {
    const user = await window.ensureNomnomUser();
    const { data, error } = await window.nomnomDb.from('manual_recipes').select('id,name,dish,minutes,image_url').eq('created_by', user.id).order('created_at', { ascending: false });
    if (error) throw error;
    myRecipes = data || [];
    $('#my-recipes').hidden = !myRecipes.length;
    $('#my-recipe-list').innerHTML = myRecipes.map(recipe => `<article class="my-recipe-row">${recipe.image_url ? `<img src="${recipe.image_url}" alt="">` : '<span>🍽️</span>'}<div><strong>${recipe.name}</strong><small>${recipe.dish} · ${recipe.minutes} min</small></div><button data-delete-recipe="${recipe.id}">Delete</button></article>`).join('');
  } catch (error) { console.info('Could not load recipe imports', error); }
}
$('#my-recipe-list').addEventListener('click', async event => {
  const button = event.target.closest('[data-delete-recipe]'); if (!button) return;
  const recipe = myRecipes.find(item => item.id === button.dataset.deleteRecipe);
  if (!recipe || !confirm(`Delete “${recipe.name}”?`)) return;
  button.disabled = true;
  const { error } = await window.nomnomDb.from('manual_recipes').delete().eq('id', recipe.id);
  if (error) { button.disabled = false; alert('The recipe could not be deleted.'); return; }
  await loadMyRecipes();
});
loadMyRecipes();
