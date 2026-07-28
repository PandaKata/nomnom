const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const localImages = {
  Pasta: 'assets/pasta.jpg', Noodles: 'assets/noodles.jpg', 'Rice dishes': 'assets/rice.jpg',
  Curry: 'assets/curry.jpg', Tacos: 'assets/tacos.jpg', Anything: 'assets/pasta.jpg'
};

const seedDefinitions = [
  ['Miso mushroom noodles','Noodles',25,'🍜'],['Crispy halloumi tacos','Tacos',30,'🌮'],['Roasted tomato orzo','Pasta',40,'🍅'],['Green coconut curry','Curry',35,'🥥'],['Smoky butter bean rice bowl','Rice dishes',20,'🫘'],
  ['Lemon courgette pasta','Pasta',22,'🍋'],['Creamy spinach gnocchi','Pasta',25,'🥬'],['One-pot harissa orzo','Pasta',30,'🌶️'],['Pesto pea linguine','Pasta',18,'🌿'],['Tomato basil ravioli','Pasta',20,'🍅'],
  ['Sesame broccoli soba','Noodles',20,'🥦'],['Chilli crisp peanut noodles','Noodles',15,'🥜'],['Gochujang tofu noodles','Noodles',28,'🌶️'],['Garlic ginger ramen','Noodles',30,'🍜'],
  ['Teriyaki mushroom rice bowl','Rice dishes',30,'🍚'],['Crispy tofu bibimbap','Rice dishes',35,'🥢'],['Roasted vegetable rice bowl','Rice dishes',40,'🥕'],['Lemony chickpea pilaf','Rice dishes',25,'🫛'],
  ['Red lentil coconut curry','Curry',30,'🧡'],['Paneer tikka masala','Curry',40,'🧀'],['Peanut sweet potato curry','Curry',35,'🍠'],['Aubergine katsu curry','Curry',45,'🍛'],
  ['Black bean tacos','Tacos',25,'🫘'],['Roasted cauliflower tacos','Tacos',35,'🌮'],['Chipotle sweetcorn tacos','Tacos',20,'🌽']
];

const seeds = seedDefinitions.map(([name,dish,minutes,emoji], index) => ({
  id: `seed-${index}`, name, dish, minutes, time: `${minutes} min`, emoji, image: localImages[dish], type: 'VEGETARIAN',
  description: `A comforting vegetarian ${dish.toLowerCase()} recipe for two.`,
  ingredients: ['Ingredients for two', 'Olive oil', 'Seasoning to taste', 'Fresh herbs or lemon'],
  method: ['Prep your ingredients.', 'Cook in a hot pan until fragrant.', 'Combine and season to taste.', 'Serve warm.'],
  warnings: [], detailsLoaded: true
}));

const state = {
  apiCatalog: null, sessionCatalog: seeds, deck: [], cursor: 0, current: null,
  matches: [], viewed: new Set(), transitioning: false, selectedIngredients: [], inviteCode: localStorage.getItem('nomnom-invite-code'),
  sessionId: localStorage.getItem('nomnom-session-id'), subscription: null, saved: [], completedRecipe: null, partnerMood: null, detailOrigin: 'swipe'
};

function key(recipe) { return recipe.id; }
function showToast(message) { $('#toast').textContent = message; $('#toast').classList.add('show'); setTimeout(() => $('#toast').classList.remove('show'), 2200); }
function sessionCode() { return `NOM-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36).slice(0, 6).toUpperCase().padEnd(6, '0')}`; }
function inviteUrl(code) {
  const wildcardHost = location.hostname === '::' || location.hostname === '[::]' || location.hostname === '0.0.0.0';
  const host = wildcardHost ? 'localhost' : location.hostname;
  const port = location.port ? `:${location.port}` : '';
  return `${location.protocol}//${host}${port}${location.pathname}?join=${encodeURIComponent(code)}`;
}
function setSession(session) {
  state.sessionId = session.id; state.inviteCode = session.invite_code;
  if (session.status === 'active') state.completedRecipe = null;
  localStorage.setItem('nomnom-session-id', session.id); localStorage.setItem('nomnom-invite-code', session.invite_code);
  if (session.status === 'completed' && session.selected_recipe) state.completedRecipe = session.selected_recipe;
  subscribeToSession(); hydrateLiveSession(); loadSessionMoods();
}
function showCompleted(session) {
  state.completedRecipe = session.selected_recipe || session.recipe || state.completedRecipe;
  if (!state.completedRecipe) return;
  $('#complete-name').textContent = state.completedRecipe.name.toLowerCase();
  show('complete');
}
function beginNewSession() {
  if (state.subscription) window.nomnomDb.removeChannel(state.subscription);
  state.subscription = null; state.sessionId = null; state.inviteCode = null; state.completedRecipe = null;
  state.matches = []; state.deck = []; state.cursor = 0; state.current = null; state.viewed = new Set(); state.transitioning = false;
  localStorage.removeItem('nomnom-session-id'); localStorage.removeItem('nomnom-invite-code');
  $('#resume-session').hidden = true; updateMatchCount(); go('connect');
}
async function createLiveSession() {
  await ensureNomnomUser(); const code = sessionCode();
  const { data, error } = await window.nomnomDb.rpc('create_session', { invite_code_input: code });
  if (error) throw error; setSession(data); return data;
}
async function joinLiveSession(code) {
  await ensureNomnomUser(); const { data, error } = await window.nomnomDb.rpc('join_session', { invite_code_input: code });
  if (error) throw error; setSession(data); return data;
}
function addLiveMatch(match) {
  const recipe = match.recipe;
  if (!recipe || state.matches.some(item => key(item) === match.recipe_id || key(item) === key(recipe))) return;
  state.matches.push(recipe); updateMatchCount();
  if ($('#swipe').classList.contains('active')) { state.current = recipe; renderMatchScreen(); show('match'); }
}
function subscribeToSession() {
  if (!state.sessionId || !window.nomnomDb) return;
  if (state.subscription) window.nomnomDb.removeChannel(state.subscription);
  state.subscription = window.nomnomDb.channel(`nomnom-session-${state.sessionId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'matches', filter: `session_id=eq.${state.sessionId}` }, payload => addLiveMatch(payload.new))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'saved_dinners', filter: `session_id=eq.${state.sessionId}` }, () => { if ($('#saved').classList.contains('active')) loadSavedDinners(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'session_members', filter: `session_id=eq.${state.sessionId}` }, () => loadSessionMoods())
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sessions', filter: `id=eq.${state.sessionId}` }, payload => { if (payload.new.status === 'completed') showCompleted(payload.new); })
    .subscribe();
}
async function hydrateLiveSession() {
  if (!state.sessionId || !window.nomnomDb) return;
  const { data: session, error: sessionError } = await window.nomnomDb.from('sessions').select('status,selected_recipe').eq('id', state.sessionId).single();
  if (!sessionError && session?.status === 'completed') showCompleted(session);
  const { data, error } = await window.nomnomDb.from('matches').select('recipe_id,recipe').eq('session_id', state.sessionId).order('created_at');
  if (error) { console.error(error); return; }
  data.forEach(match => addLiveMatch(match));
}
function show(id) {
  $$('.screen').forEach(screen => screen.classList.toggle('active', screen.id === id));
}
function go(id) {
  show(id);
  if (id === 'filters') loadSessionMoods();
  if (id === 'swipe') renderSwipe();
  if (id === 'results') renderResults();
  if (id === 'saved') renderSaved();
}
function dishFor(name) {
  const value = name.toLowerCase();
  if (/pasta|penne|linguine|cannelloni|orzo|ravioli|spaghetti/.test(value)) return 'Pasta';
  if (/noodle|udon|ramen|yaki/.test(value)) return 'Noodles';
  if (/rice|pilaf|risotto|biryani/.test(value)) return 'Rice dishes';
  if (/curry|masala|dal fry/.test(value)) return 'Curry';
  if (/taco|fajita|quesadilla/.test(value)) return 'Tacos';
  return 'Anything';
}
function warningsFor(ingredients) {
  const text = ingredients.join(' ').toLowerCase(); const warnings = [];
  if (/wheat|flour|pasta|noodle|bread|couscous|soy sauce|tortilla|wrap/.test(text)) warnings.push('may contain gluten');
  if (/milk|cream|cheese|butter|yoghurt|yogurt|feta|paneer/.test(text)) warnings.push('may contain lactose');
  if (/peanut|cashew|almond|walnut|pistachio|hazelnut|nut/.test(text)) warnings.push('may contain nuts');
  return warnings;
}
function apiRecipe(summary, index) {
  const minutes = 15 + (index % 7) * 5;
  return {
    id: `mealdb-${summary.idMeal}`, apiId: summary.idMeal, name: summary.strMeal, dish: dishFor(summary.strMeal), minutes,
    time: `${minutes} min`, emoji: '🍽️', image: summary.strMealThumb, type: 'VEGETARIAN',
    description: `A vegetarian ${summary.strArea || ''} recipe from TheMealDB.`.trim(), ingredients: [],
    method: [], warnings: [], detailsLoaded: false, detailsRequested: false
  };
}
async function loadRecipeApi() {
  try {
    const response = await fetch('https://www.themealdb.com/api/json/v1/1/filter.php?c=Vegetarian');
    if (!response.ok) throw new Error('Recipe API unavailable');
    const data = await response.json();
    const unique = [...new Map((data.meals || []).map(meal => [meal.idMeal, meal])).values()];
    if (unique.length) state.apiCatalog = unique.slice(0, 80).map(apiRecipe);
  } catch (error) { console.warn('Using local recipes.', error); }
}
async function hydrate(recipe) {
  if (!recipe.apiId || recipe.detailsLoaded || recipe.detailsRequested) return;
  recipe.detailsRequested = true;
  try {
    const response = await fetch(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${recipe.apiId}`);
    const meal = (await response.json()).meals?.[0];
    if (!meal) return;
    const ingredients = [];
    for (let i = 1; i <= 20; i += 1) {
      const ingredient = meal[`strIngredient${i}`]?.trim(); const measure = meal[`strMeasure${i}`]?.trim();
      if (ingredient) ingredients.push([measure, ingredient].filter(Boolean).join(' '));
    }
    recipe.ingredients = ingredients.length ? ingredients : ['See recipe source for ingredients.'];
    recipe.method = (meal.strInstructions || 'See recipe source for instructions.').split(/\r?\n/).filter(Boolean);
    if (!recipe.method.length) recipe.method = ['See recipe source for instructions.'];
    recipe.warnings = warningsFor(recipe.ingredients); recipe.detailsLoaded = true;
    if (state.current === recipe && $('#swipe').classList.contains('active')) renderSwipe();
    if (state.current === recipe && $('#details-screen').classList.contains('active')) renderDetails(recipe);
  } catch (error) { console.warn('Could not load recipe details.', error); }
  finally { recipe.detailsRequested = false; }
}

function selectedChoice(filter) {
  const active = $(`[data-filter="${filter}"] .selected`)?.textContent;
  return active && active !== 'Anything' ? active : null;
}
function renderPartnerMood() {
  const note = $('#partner-mood-note'); note.hidden = !state.partnerMood;
  if (state.partnerMood) $('#partner-mood-value').textContent = state.partnerMood.toLowerCase();
}
async function loadSessionMoods() {
  if (!state.sessionId || !window.nomnomDb) { state.partnerMood = null; renderPartnerMood(); return; }
  const { data: { user } } = await window.nomnomDb.auth.getUser();
  if (!user) return;
  const { data, error } = await window.nomnomDb.from('session_members').select('user_id,mood').eq('session_id', state.sessionId);
  if (error) { console.error(error); return; }
  state.partnerMood = data.find(member => member.user_id !== user.id)?.mood || null;
  renderPartnerMood();
}
async function saveOwnMood() {
  const mood = selectedChoice('dish');
  const { error } = await window.nomnomDb.rpc('set_session_mood', { target_session: state.sessionId, target_mood: mood });
  if (error) { console.error(error); showToast('Your mood could not be saved'); return; }
  await loadSessionMoods();
}
function selectedTime() {
  const choice = $(`[data-filter="time"] .selected`)?.textContent;
  return choice === 'Under 30 min' ? 29 : choice === '30–45 min' ? 45 : Infinity;
}
function updateMatchCount() { $('#match-count').textContent = `${state.matches.length} of 3 matches`; }
async function startSession() {
  if (!state.sessionId) { showToast('Create or join a dinner session first'); go('connect'); return; }
  if (state.completedRecipe) { showCompleted({ selected_recipe: state.completedRecipe }); return; }
  await saveOwnMood();
  const ownMood = selectedChoice('dish');
  const moods = new Set([ownMood, state.partnerMood].filter(Boolean));
  state.sessionCatalog = state.apiCatalog || seeds;
  state.deck = state.sessionCatalog
    .filter(recipe => recipe.minutes <= selectedTime())
    .slice()
    .sort((a, b) => Number(moods.has(b.dish)) - Number(moods.has(a.dish)));
  state.cursor = 0; state.current = null; state.matches = []; state.viewed = new Set(); state.transitioning = false;
  updateMatchCount(); go('swipe');
}
function resetCard() {
  const card = $('#recipe-card'); card.style.removeProperty('opacity'); card.style.removeProperty('transform');
}
function renderSwipe() {
  if (state.matches.length >= 3) { go('results'); return; }
  const recipe = state.deck[state.cursor];
  if (!recipe) { showPoolComplete(); return; }
  state.current = recipe; resetCard();
  $('#recipe-name').innerHTML = recipe.name.replace(' ', '<br>');
  $('#recipe-type').textContent = recipe.type; $('#recipe-time').textContent = recipe.time; $('#recipe-emoji').textContent = recipe.emoji;
  $('#recipe-description').textContent = recipe.description;
  const image = $('#recipe-image'); image.style.backgroundImage = recipe.image ? `url("${recipe.image}")` : ''; image.classList.toggle('no-photo', !recipe.image);
  $('#warning-row').innerHTML = recipe.warnings.map(warning => `<span>${warning}</span>`).join('');
  hydrate(recipe);
}
function showPoolComplete() {
  renderMatchCards(state.matches); const count = state.matches.length;
  $('.results-top .eyebrow').textContent = 'THAT’S THE CURRENT POOL';
  $('.results-top h2').innerHTML = count ? `${count === 1 ? 'One' : count === 2 ? 'Two' : count} match${count === 1 ? '' : 'es'}<br>so far.` : 'No matches<br>yet.';
  $('.results-top .subcopy').textContent = count ? 'Tap a match to view its recipe, or broaden preferences for unseen ideas.' : 'Broaden preferences or adjust filters for a fresh pool.';
  $('#broaden-pool').hidden = false; $('#results-action').textContent = 'Finish for now'; $('#results-action').dataset.go = 'welcome'; show('results');
}
function decide(like) {
  if (state.transitioning || !state.current) return;
  state.transitioning = true; const recipe = state.current; const card = $('#recipe-card');
  card.style.transform = `translateX(${like ? 120 : -120}px) rotate(${like ? 8 : -8}deg)`; card.style.opacity = '0';
  setTimeout(async () => {
    state.viewed.add(key(recipe)); state.cursor += 1;
    const { data: isMatch, error } = await window.nomnomDb.rpc('record_swipe', {
      target_session: state.sessionId, target_recipe_id: key(recipe), target_decision: like, target_recipe: recipe
    });
    if (error) { state.transitioning = false; showToast('Your swipe could not be saved'); renderSwipe(); return; }
    if (isMatch && !state.matches.some(match => key(match) === key(recipe))) {
      state.matches.push(recipe); updateMatchCount(); state.transitioning = false; renderMatchScreen(); show('match'); return;
    }
    state.transitioning = false; renderSwipe();
  }, 220);
}
function renderMatchScreen() {
  const finished = state.matches.length === 3; const list = $('#final-match-list'); list.hidden = !finished;
  if (finished) {
    $('#match-name').innerHTML = 'three dinner<br>matches'; $('.match .subcopy').textContent = 'You both liked these. Pick one together and get cooking.';
    list.innerHTML = state.matches.map((recipe, index) => `<button class="final-match-card" data-final-result="${index}">${recipe.image ? `<img src="${recipe.image}" alt="">` : `<span>${recipe.emoji}</span>`}<div>${recipe.name}</div></button>`).join('');
    $('#keep-swiping').hidden = true; $('#view-match').hidden = true;
  } else {
    $('#match-name').textContent = state.current.name.toLowerCase(); $('.match .subcopy').innerHTML = `That’s <strong>${state.matches.length}</strong> of 3 dinner matches. Keep exploring or save this one for later.`;
    $('#keep-swiping').hidden = false; $('#keep-swiping').innerHTML = 'Keep swiping <b>→</b>'; $('#view-match').hidden = false;
  }
}
function renderMatchCards(recipes) {
  $('#match-list').innerHTML = recipes.map((recipe, index) => `<button data-result="${index}"><span>${recipe.emoji}</span><div>${recipe.name}<small>${recipe.time} · serves 2 · view recipe</small></div></button>`).join('');
}
function renderResults() {
  $('.results-top .eyebrow').textContent = 'DINNER IS DECIDED'; $('.results-top h2').innerHTML = 'Your three<br>shared picks.';
  $('.results-top .subcopy').textContent = 'You both liked these. Pick one, then get cooking.'; renderMatchCards(state.matches);
  $('#broaden-pool').hidden = true; $('#results-action').textContent = 'Start a new round'; $('#results-action').dataset.go = 'filters';
}
function broadenSession() {
  const unseen = state.sessionCatalog.filter(recipe => !state.viewed.has(key(recipe)) && !state.matches.some(match => key(match) === key(recipe)));
  if (!unseen.length) { $('.results-top .subcopy').textContent = 'You have seen every recipe in this session. Adjust filters to start a new pool.'; $('#broaden-pool').hidden = true; return; }
  state.deck = unseen; state.cursor = 0; state.current = null; state.transitioning = false; show('swipe'); renderSwipe();
}
function renderDetails(recipe) {
  state.detailOrigin = $('#match').classList.contains('active') ? 'match' : $('#results').classList.contains('active') ? 'results' : $('#saved').classList.contains('active') ? 'saved' : $('#complete').classList.contains('active') ? 'complete' : 'swipe';
  state.current = recipe; const hero = $('#detail-hero'); hero.textContent = recipe.image ? '' : recipe.emoji; hero.style.backgroundImage = recipe.image ? `url("${recipe.image}")` : '';
  $('#detail-type').textContent = `${recipe.type} · ${recipe.time.toUpperCase()}`; $('#detail-name').textContent = recipe.name;
  $('#ingredient-list').innerHTML = recipe.ingredients.map(item => `<li>${item}</li>`).join(''); $('#method-list').innerHTML = recipe.method.map(item => `<li>${item}</li>`).join(''); $('#serves').textContent = 2; show('details-screen'); hydrate(recipe);
}
function savedRecipes() { try { return JSON.parse(localStorage.getItem('nomnom-saved-recipes') || '[]'); } catch { return []; } }
function persistSaved(recipes) { try { localStorage.setItem('nomnom-saved-recipes', JSON.stringify(recipes)); } catch (error) { console.warn('Could not save recipe.', error); } }
async function saveCurrentRecipe() {
  if (!state.current) return;
  if (state.sessionId) {
    const { data, error } = await window.nomnomDb.rpc('complete_dinner', { target_session: state.sessionId, target_recipe: state.current });
    if (error) { console.error(error); showToast('This dinner could not be chosen'); return; }
    showCompleted(data); return;
  }
  const saved = savedRecipes(); const alreadySaved = saved.some(recipe => recipe.id === state.current.id);
  if (!alreadySaved) persistSaved([{ ...state.current, savedAt: Date.now() }, ...saved]);
  showToast(alreadySaved ? 'Already saved' : 'Saved for tonight');
}
function drawSaved(saved) {
  state.saved = saved;
  $('#saved-list').innerHTML = saved.length ? saved.map((recipe, index) => `<div class="saved-row"><button class="saved-delete" data-delete-saved="${index}">Delete</button><button class="saved-recipe" data-saved="${index}">${recipe.image ? `<img src="${recipe.image}" alt="">` : `<span>${recipe.emoji}</span>`}<div>${recipe.name}<small>${recipe.time} · serves 2 · view recipe</small></div></button></div>`).join('') : '<p class="subcopy">Nothing saved yet. Choose a recipe for tonight and it will appear here.</p>';
}
async function loadSavedDinners() {
  if (!state.sessionId) { drawSaved(savedRecipes()); return; }
  const { data, error } = await window.nomnomDb.from('saved_dinners').select('id,recipe,created_at').eq('session_id', state.sessionId).order('created_at', { ascending: false });
  if (error) { console.error(error); showToast('Saved dinners could not be loaded'); return; }
  drawSaved(data.map(item => ({ ...item.recipe, savedRecordId: item.id })));
}
function renderSaved() { loadSavedDinners(); }
async function deleteSaved(index) {
  const recipe = state.saved[index]; if (!recipe) return;
  if (recipe.savedRecordId) {
    const { error } = await window.nomnomDb.from('saved_dinners').delete().eq('id', recipe.savedRecordId);
    if (error) { console.error(error); showToast('This dinner could not be deleted'); return; }
    await loadSavedDinners(); return;
  }
  const saved = savedRecipes(); saved.splice(index, 1); persistSaved(saved); drawSaved(saved);
}
function openIngredients() {
  const options = ['Pasta','Noodles','Rice','Eggs','Mushrooms','Tomatoes','Garlic','Broccoli','Beans','Yoghurt'];
  $('#ingredient-options').innerHTML = options.map(option => `<button class="ingredient-option ${state.selectedIngredients.includes(option) ? 'selected' : ''}" data-ingredient="${option}">${option}</button>`).join('');
  $$('.ingredient-option').forEach(button => button.addEventListener('click', () => { const value = button.dataset.ingredient; state.selectedIngredients = state.selectedIngredients.includes(value) ? state.selectedIngredients.filter(item => item !== value) : [...state.selectedIngredients, value]; button.classList.toggle('selected'); }));
  $('#ingredient-sheet').classList.add('open');
}

$$('[data-go]').forEach(button => button.addEventListener('click', () => go(button.dataset.go)));
$$('.chip').forEach(chip => chip.addEventListener('click', () => { const group = chip.parentElement; if (group.dataset.filter === 'time' || group.dataset.filter === 'dish') { group.querySelectorAll('.chip').forEach(item => item.classList.remove('selected')); chip.classList.add('selected'); if (group.dataset.filter === 'dish' && state.sessionId) saveOwnMood(); } else chip.classList.toggle('selected'); }));
$('#invite').addEventListener('click', async () => {
  try { const session = await createLiveSession(); $('#invite-code').textContent = session.invite_code; go('invite-screen'); }
  catch (error) { console.error(error); showToast('We could not create your dinner session'); }
});
$('#open-join').addEventListener('click', () => { $('#join-code').value = ''; go('join-screen'); $('#join-code').focus(); });
async function joinFromCode() {
  const code = $('#join-code').value.trim().toUpperCase();
  if (!/^NOM-[A-Z0-9]{6}$/.test(code)) { showToast('Enter a valid dinner code'); return; }
  try { const session = await joinLiveSession(code); showToast('You joined the dinner session'); session.status === 'completed' ? showCompleted(session) : go('filters'); }
  catch (error) { console.error(error); showToast('This dinner code is invalid or expired'); }
}
$('#join-code-button').addEventListener('click', joinFromCode);
$('#join-code').addEventListener('keydown', event => { if (event.key === 'Enter') joinFromCode(); });
$('#continue-to-preferences').addEventListener('click', () => go('filters'));
$('#copy-invite').addEventListener('click', () => { const code = state.inviteCode || $('#invite-code').textContent; navigator.clipboard?.writeText(inviteUrl(code)); showToast('Invite link copied'); });
$('#share-session').addEventListener('click', () => {
  if (!state.inviteCode) { showToast('Invite link is not available on this device'); return; }
  navigator.clipboard?.writeText(inviteUrl(state.inviteCode));
  showToast('Invite link copied');
});
$('#start-swiping').addEventListener('click', startSession);
$('#like').addEventListener('click', () => decide(true)); $('#nope').addEventListener('click', () => decide(false));
$('#keep-swiping').addEventListener('click', () => state.matches.length >= 3 ? go('results') : (show('swipe'), renderSwipe()));
$('#view-match').addEventListener('click', () => renderDetails(state.matches.at(-1)));
$('#broaden-pool').addEventListener('click', broadenSession);
$('#match-list').addEventListener('click', event => { const button = event.target.closest('button[data-result]'); if (button) renderDetails(state.matches[Number(button.dataset.result)]); });
$('#final-match-list').addEventListener('click', event => { const button = event.target.closest('button[data-final-result]'); if (button) renderDetails(state.matches[Number(button.dataset.finalResult)]); });
$('#details-back').addEventListener('click', () => {
  if (state.detailOrigin === 'match') { renderMatchScreen(); show('match'); return; }
  if (state.detailOrigin === 'results') { state.matches.length === 3 ? go('results') : showPoolComplete(); return; }
  if (state.detailOrigin === 'saved') { go('saved'); return; }
  if (state.detailOrigin === 'complete') { showCompleted({ selected_recipe: state.completedRecipe }); return; }
  show('swipe'); renderSwipe();
});
$('#results-action').addEventListener('click', () => {
  const action = $('#results-action').dataset.go;
  if (action === 'filters') {
    state.matches = []; state.deck = []; state.cursor = 0; state.current = null; state.viewed = new Set(); state.transitioning = false; updateMatchCount();
    $('#final-match-list').innerHTML = ''; $('#final-match-list').hidden = true; show('filters'); return;
  }
  go(action || 'welcome');
});
$('#ingredients').addEventListener('click', openIngredients); $('#close-ingredients').addEventListener('click', () => $('#ingredient-sheet').classList.remove('open'));
$('#save-ingredients').addEventListener('click', () => { $('#ingredients').textContent = state.selectedIngredients.length ? `✓ ${state.selectedIngredients.join(', ')}` : '+ Add ingredients'; $('#ingredient-sheet').classList.remove('open'); });
$('#minus').addEventListener('click', () => { const value = Math.max(1, Number($('#serves').textContent) - 1); $('#serves').textContent = value; });
$('#plus').addEventListener('click', () => $('#serves').textContent = Number($('#serves').textContent) + 1);
$('#choose-recipe').addEventListener('click', saveCurrentRecipe);
$('#open-saved').addEventListener('click', () => go('saved'));
$('#resume-session').addEventListener('click', () => go('filters'));
$('#complete-view-recipe').addEventListener('click', () => renderDetails(state.completedRecipe));
$('#complete-saved').addEventListener('click', () => go('saved'));
$('#start-new-session').addEventListener('click', beginNewSession);
$('#start-new-session-home').addEventListener('click', beginNewSession);
$('#saved-list').addEventListener('click', event => {
  if (Date.now() < savedSwipeUntil) return;
  const deleteButton = event.target.closest('[data-delete-saved]'); if (deleteButton) { deleteSaved(Number(deleteButton.dataset.deleteSaved)); return; }
  const recipeButton = event.target.closest('[data-saved]'); if (recipeButton) renderDetails(state.saved[Number(recipeButton.dataset.saved)]);
});

let pointerStart = null; const card = $('#recipe-card');
card.addEventListener('pointerdown', event => { pointerStart = event.clientX; card.setPointerCapture(event.pointerId); });
card.addEventListener('pointermove', event => { if (pointerStart === null) return; const delta = event.clientX - pointerStart; card.style.transform = `translateX(${delta}px) rotate(${delta / 20}deg)`; $('.like-stamp').style.opacity = delta > 20 ? Math.min(delta / 100, 1) : 0; $('.nope-stamp').style.opacity = delta < -20 ? Math.min(-delta / 100, 1) : 0; });
card.addEventListener('pointerup', event => { if (pointerStart === null) return; const delta = event.clientX - pointerStart; pointerStart = null; $('.like-stamp').style.opacity = 0; $('.nope-stamp').style.opacity = 0; if (Math.abs(delta) > 85) decide(delta > 0); else { resetCard(); if (Math.abs(delta) < 5 && state.current) renderDetails(state.current); } });

let savedPointer = null, savedSwipeUntil = 0;
$('#saved-list').addEventListener('pointerdown', event => { const recipe = event.target.closest('.saved-recipe'); if (!recipe) return; savedPointer = { x: event.clientX, recipe }; recipe.setPointerCapture(event.pointerId); });
$('#saved-list').addEventListener('pointermove', event => { if (!savedPointer) return; const delta = Math.min(0, Math.max(-88, event.clientX - savedPointer.x)); savedPointer.recipe.style.transform = `translateX(${delta}px)`; });
$('#saved-list').addEventListener('pointerup', event => { if (!savedPointer) return; const delta = event.clientX - savedPointer.x; const row = savedPointer.recipe.closest('.saved-row'); savedPointer.recipe.style.transform = ''; row.classList.toggle('revealed', delta < -45); if (Math.abs(delta) > 5) savedSwipeUntil = Date.now() + 300; savedPointer = null; });

loadRecipeApi();

const joinCode = new URLSearchParams(location.search).get('join');
if (joinCode) {
  joinLiveSession(joinCode.toUpperCase()).then(session => { showToast('You joined the dinner session'); session.status === 'completed' ? showCompleted(session) : go('filters'); history.replaceState({}, '', location.pathname); })
    .catch(error => { console.error(error); showToast('This invite link is invalid or expired'); });
} else if (state.sessionId) { $('#resume-session').hidden = false; subscribeToSession(); }

function updateWelcomeMotion() {
  if (!$('#welcome').classList.contains('active')) return;
  const progress = Math.min(Math.max(window.scrollY, 0) / 260, 1);
  const art = $('.welcome-art');
  art.classList.toggle('carousel-next', progress > .48);
  art.style.setProperty('--hero-card-scale', String(1 - progress * 0.22));
  art.style.setProperty('--hero-card-lift', `${-progress * 28}px`);
  art.style.setProperty('--hero-carousel-shift', `${-progress * 165}px`);
  art.style.setProperty('--hero-curry-scale', String(.82 - progress * .14));
  art.style.setProperty('--hero-curry-opacity', String(.72 - progress * .4));
  art.style.setProperty('--hero-pasta-scale', String(1 - progress * .18));
  art.style.setProperty('--hero-pasta-opacity', String(1 - progress * .3));
  art.style.setProperty('--hero-noodles-scale', String(.82 + progress * .5));
  art.style.setProperty('--hero-noodles-opacity', String(.72 + progress * .28));
  art.style.setProperty('--hero-rice-scale', String(.67 + progress * .15));
  art.style.setProperty('--hero-rice-opacity', String(.5 + progress * .22));
}
window.addEventListener('scroll', updateWelcomeMotion, { passive: true });
