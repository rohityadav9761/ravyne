// Fetch products and sort by ID ascending
let products = [];
const productGrid = document.getElementById('productGrid');
const cartToggle = document.getElementById('cartToggle');
const cartClose = document.getElementById('cartClose');
const cartDrawer = document.getElementById('cartDrawer');
const overlay = document.getElementById('overlay');
const cartItems = document.getElementById('cartItems');
const cartTotalEl = document.getElementById('cartTotal');
const cartCountEl = document.getElementById('cartCount');
const checkoutBtn = document.getElementById('checkoutBtn');
const checkoutModal = document.getElementById('checkoutModal');
const orderForm = document.getElementById('orderForm');
const orderStatus = document.getElementById('orderStatus');
const yearEl = document.getElementById('year');

const CART_KEY = 'rayvne-cart-v1';
let cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]');

function saveCart() { localStorage.setItem(CART_KEY, JSON.stringify(cart)); }

// Basic client-side user session
const USER_KEY = 'rayvne-user';
function getUser(){ try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; } }
function setUser(u){ localStorage.setItem(USER_KEY, JSON.stringify(u)); }

function prefillFromUser(){
  if (!orderForm) return;
  const u = getUser();
  if (!u) return;
  if (orderForm.name) orderForm.name.value = u.name || orderForm.name.value || '';
  if (orderForm.phone) orderForm.phone.value = u.phone || orderForm.phone.value || '';
}

function formatCurrency(n){ return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n); }

async function fetchProducts() {
  try {
    const res = await fetch('/api/products');
    products = await res.json();
    products.sort((a,b)=> Number(a.id)-Number(b.id));
  } catch(e){ products=[]; console.error(e); }
}

function renderProducts() {
  productGrid.innerHTML = products.map(p => `
    <article class="card" data-id="${p.id}">
      <div class="card__img" style="background-image:url('${p.image}')"></div>
      <div class="card__body">
        <div class="card__title">${p.name}</div>
        <div class="card__meta">${p.tagline}</div>
        <div class="card__actions">
          <span class="price">${formatCurrency(p.price)}</span>
          <button class="btn btn--primary" data-add> Add to Cart </button>
        </div>
      </div>
    </article>
  `).join('');
}

function addToCart(productId) {
  // Block adding if not logged in
  const u = getUser();
  if(!u){
    localStorage.setItem('rayvne-next', `add:${productId}`);
    window.location.href = '/register.html';
    return;
  }
  const exists = cart.find(i=>i.id===productId);
  if(exists) exists.qty+=1;
  else {
    const product = products.find(p=>p.id===productId);
    if(!product) return;
    cart.push({id:product.id,name:product.name,price:product.price,image:product.image,qty:1});
  }
  saveCart(); renderCart();
}

function removeFromCart(productId){ cart = cart.filter(i=>i.id!==productId); saveCart(); renderCart(); }
function setQty(productId,qty){ const item=cart.find(i=>i.id===productId); if(!item)return; item.qty=Math.max(1,qty); saveCart(); renderCart(); }
function cartTotal(){ return cart.reduce((sum,i)=>sum+i.price*i.qty,0); }

function renderCart(){
  if(!cart.length){ cartItems.innerHTML='<p>Your cart is empty.</p>'; cartTotalEl.textContent=formatCurrency(0); cartCountEl.textContent='0'; checkoutBtn.disabled=true; return; }
  const html = cart.map(i=>`
    <div class="cart-item" data-id="${i.id}">
      <div class="cart-item__img" style="background-image:url('${i.image}')"></div>
      <div>
        <div><strong>${i.name}</strong></div>
        <div>${formatCurrency(i.price)}</div>
        <div class="qty">
          <button data-dec>-</button><span>${i.qty}</span><button data-inc>+</button>
        </div>
      </div>
      <button class="icon-btn" data-remove>🗑️</button>
    </div>
  `).join('');
  cartItems.innerHTML = html;
  const total = cartTotal();
  const count = cart.reduce((sum,i)=>sum+i.qty,0);
  cartTotalEl.textContent = formatCurrency(total);
  cartCountEl.textContent = String(count);
  checkoutBtn.disabled=false;
  // ensure modal exists before attaching
  if (checkoutBtn && checkoutModal) {
    checkoutBtn.onclick = () => {
      const user = getUser();
      if (!user) {
        // Remember intent and redirect to registration
        localStorage.setItem('rayvne-next', 'checkout');
        window.location.href = '/register.html';
        return;
      }
      checkoutModal.showModal();
      prefillFromUser();
    };
  }
}

cartToggle.addEventListener('click',()=>{ cartDrawer.classList.add('open'); overlay.hidden=false; });
cartClose.addEventListener('click',()=>{ cartDrawer.classList.remove('open'); overlay.hidden=true; });
overlay.addEventListener('click',()=>{ cartDrawer.classList.remove('open'); overlay.hidden=true; });

productGrid.addEventListener('click',e=>{
  const btn=e.target.closest('[data-add]');
  if(btn){
    const id = btn.closest('.card')?.dataset.id;
    if(!id) return;
    const u = getUser();
    if(!u){
      // Require registration/login before adding to cart
      localStorage.setItem('rayvne-next', `add:${id}`);
      window.location.href = '/register.html';
      return;
    }
    addToCart(id);
  }
});

cartItems.addEventListener('click',e=>{
  const row = e.target.closest('.cart-item'); if(!row)return; const id=row.dataset.id;
  if(e.target.matches('[data-remove]')) removeFromCart(id);
  if(e.target.matches('[data-inc]')) setQty(id,(cart.find(i=>i.id===id)?.qty||1)+1);
  if(e.target.matches('[data-dec]')) setQty(id,(cart.find(i=>i.id===id)?.qty||1)-1);
});

// Handle order submission
if (orderForm) {
  orderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    orderStatus.textContent = 'Placing order...';

    const form = new FormData(orderForm);
    const customer = Object.fromEntries(form.entries());

    // Build order payload
    const items = cart.map(i => ({
      productId: i.id,
      name: i.name,
      qty: i.qty,
      price: i.price,
      size: customer.size || '',
      color: customer.color || ''
    }));

    const user = getUser();
    const payload = {
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      city: customer.city,
      state: customer.state,
      postalCode: customer.postalCode,
      paid: customer.paid === 'true',
      notes: customer.notes || '',
      userId: user ? user.id : null,
      items
    };

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Failed to place order');
      const saved = await res.json();
      orderStatus.textContent = `Order placed! ID: ${saved.id}`;
      // Clear cart and close modal
      cart = [];
      saveCart();
      renderCart();
      setTimeout(()=> checkoutModal.close(), 800);
      orderForm.reset();
    } catch (err) {
      console.error(err);
      orderStatus.textContent = 'Error placing order. Please try again.';
    }
  });
}

(async()=>{
  await fetchProducts();
  renderProducts();
  renderCart();
  yearEl.textContent = new Date().getFullYear();
})();
