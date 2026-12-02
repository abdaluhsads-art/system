(() => {
  const endpoint = "/demo/session";
  const timer = document.querySelector("#demo-timer");
  const app = document.querySelector("#app");
  let snapshot;
  let deadline = Infinity;
  let queue = Promise.resolve();
  let expired = false;

  function end() {
    if (expired) return;
    expired = true;
    app.hidden = true;
    app.inert = true;
    location.replace("/demo/expired");
  }

  function tick() {
    if (!Number.isFinite(deadline)) return;
    const remaining = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    timer.textContent = [Math.floor(remaining / 60), remaining % 60]
      .map((part) => String(part).padStart(2, "0")).join(":");
    if (remaining === 0) end();
  }

  async function request(method, body) {
    const response = await fetch(endpoint, {
      method, credentials: "same-origin", cache: "no-store",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 410) {
      end();
      throw new Error("انتهت التجربة");
    }
    if (!response.ok && response.status !== 409) throw new Error("تعذر الاتصال بمساحة التجربة");
    const data = await response.json();
    if (data.status === "active") {
      deadline = Math.min(deadline, performance.now() + data.expires_at - data.server_now);
      tick();
    }
    return data;
  }

  function serialize(action) {
    const result = queue.then(action);
    queue = result.catch(() => {});
    return result;
  }

  async function refresh() {
    snapshot = await request("GET");
    return snapshot;
  }

  function run(operation, changesData = false) {
    return serialize(async () => {
      if (expired || performance.now() >= deadline) {
        end();
        throw new Error("انتهت التجربة");
      }
      if (!snapshot) await refresh();
      if (!changesData) return operation(snapshot.state);
      for (let attempt = 0; attempt < 3; attempt++) {
        const draft = structuredClone(snapshot.state);
        const result = operation(draft);
        const saved = await request("POST", { state: draft, revision: snapshot.revision });
        if (saved.status === "active") {
          snapshot = saved;
          return result;
        }
        await refresh();
      }
      throw new Error("تغيّرت بيانات التجربة. جرّب مرة ثانية.");
    }).then((data) => ({ data, error: null }),
      (error) => ({ data: null, error: { message: error.message, code: error.code } }));
  }

  function query(table) {
    const filters = [], sort = [];
    let kind = "select", includeRows = true, options = {}, values, one, first = 0, last;
    const builder = {
      select() { includeRows = true; return builder; },
      eq(key, value) { filters.push((row) => row[key] === value); return builder; },
      in(key, list) { filters.push((row) => list.includes(row[key])); return builder; },
      order(key) { sort.push(key); return builder; },
      range(start, end) { first = start; last = end + 1; return builder; },
      single() { one = "required"; return builder; },
      maybeSingle() { one = "optional"; return builder; },
      update(row) { kind = "update"; includeRows = false; values = row; return builder; },
      upsert(rows, config = {}) { kind = "upsert"; includeRows = false; options = config; values = rows; return builder; },
      delete() { kind = "delete"; includeRows = false; return builder; },
      then(resolve, reject) {
        return run((state) => {
          const rows = state[table];
          if (!Array.isArray(rows)) throw new Error("بيانات غير متاحة");
          const owner = snapshot.session_id;
          const matches = (row) => filters.every((filter) => filter({ ...row, user_id: owner }));
          let output = rows.filter(matches);
          if (kind === "delete") state[table] = rows.filter((row) => !matches(row));
          if (kind === "update") {
            for (const row of output) Object.assign(row, values);
          }
          if (kind === "upsert") {
            output = [];
            for (const value of Array.isArray(values) ? values : [values]) {
              const previous = rows.find((row) => row.id === value.id);
              if (previous && options.ignoreDuplicates) continue;
              if (previous) {
                Object.assign(previous, value);
                output.push(previous);
              } else {
                const row = { ...value };
                if (table === "expenses") row.date ||= new Date().toISOString();
                rows.push(row);
                output.push(row);
              }
            }
          }
          if (!includeRows) return null;
          output = output.map((row) => ({ ...row, user_id: owner }));
          output.sort((a, b) => {
            for (const key of sort) {
              const comparison = String(a[key]).localeCompare(String(b[key]), "ar");
              if (comparison) return comparison;
            }
            return 0;
          });
          output = output.slice(first, last);
          if (one === "required" && output.length !== 1) throw new Error("السجل غير موجود");
          return one ? output[0] || null : output;
        }, kind !== "select").then(resolve, reject);
      },
    };
    return builder;
  }

  function domainError(message) {
    throw Object.assign(new Error(message), { code: "P0001" });
  }

  function moveStock(state, input) {
    const { p_id: id, p_product_id: productId, p_action: action, p_warehouse: location, p_units: units } = input;
    const product = state.products.find((row) => row.id === productId);
    if (!product) domainError("الصنف غير موجود");
    const movement = state.movements.find((row) => row.id === id);
    if (movement) {
      if (JSON.stringify(movement) !== JSON.stringify({ id, productId, action, location, units })) {
        domainError("تغيّرت بيانات الحركة");
      }
      return product;
    }
    const stock = location === "main" ? "main_qty" : "qty";
    if (action !== "receive" && product[stock] < units) domainError("الكمية المطلوبة أكبر من الرصيد السليم بالمخزن");
    if (action === "receive") product.main_qty += units;
    else {
      product[stock] -= units;
      if (action === "transfer") product.qty += units;
      else {
        const condition = location + "_" + action + "_qty";
        product[condition] = (product[condition] || 0) + units;
      }
    }
    state.movements.push({ id, productId, action, location, units });
    return product;
  }

  function saleRows(state, id, productIds) {
    return {
      sale: state.sales.find((row) => row.id === id),
      items: state.sale_items.filter((row) => row.sale_id === id),
      payments: state.payments.filter((row) => row.sale_id === id),
      products: state.products.filter((row) => productIds.includes(row.id)),
    };
  }

  function removeSale(state, id) {
    const affected = [];
    for (const item of state.sale_items.filter((row) => row.sale_id === id)) {
      const product = state.products.find((row) => row.id === item.product_id);
      if (!product) continue;
      product.qty += item.qty;
      affected.push(product.id);
    }
    state.sales = state.sales.filter((row) => row.id !== id);
    state.sale_items = state.sale_items.filter((row) => row.sale_id !== id);
    state.payments = state.payments.filter((row) => row.sale_id !== id);
    return affected;
  }

  function saveSale(state, input) {
    const { p_id: id, p_editing: editing, p_customer_id: customer_id,
      p_date: date, p_discount: discount, p_paid: tendered, p_items: requested } = input;
    const previous = saleRows(state, id, []);
    if (previous.sale && !editing) return saleRows(state, id, previous.items.map((item) => item.product_id));
    if (editing && !previous.sale) domainError("الفاتورة غير موجودة");
    if (customer_id && !state.customers.some((row) => row.id === customer_id)) domainError("العميل غير موجود");
    const affected = removeSale(state, id);
    const totals = new Map();
    for (const item of requested) totals.set(item.product_id, (totals.get(item.product_id) || 0) + item.units);
    if (!totals.size) domainError("أضف أصناف للفاتورة");
    let subtotal = 0;
    for (const [product_id, qty] of totals) {
      const product = state.products.find((row) => row.id === product_id);
      if (!product || product.qty < qty) domainError("رصيد المحل ما يكفي لإتمام البيع");
      const { name, sell_price, buy_price } = product;
      product.qty -= qty;
      affected.push(product_id);
      subtotal += sell_price * qty;
      state.sale_items.push({ id: id + ":" + product_id, sale_id: id, product_id, name, qty, sell_price, buy_price });
    }
    const total = Math.max(subtotal - discount, 0);
    const paid = Math.min(tendered, total);
    if (!customer_id && paid < total) domainError("اختَر عميل حتى تسجّل المبلغ المتبقي");
    state.sales.push({ id, customer_id, date, total, discount, paid });
    if (paid > 0) state.payments.push({ id: id + ":payment", date, customer_id, sale_id: id, amount: paid, note: "دفعة عند البيع" });
    return saleRows(state, id, affected);
  }

  const procedures = {
    move_product_stock: moveStock,
    save_inventory_sale: saveSale,
    delete_inventory_sale: (state, input) => {
      const ids = removeSale(state, input.p_id);
      return state.products.filter((row) => ids.includes(row.id));
    },
  };

  window.DemoAdapter = {
    from: query,
    rpc: (name, input) => run((state) => procedures[name](state, input), true),
    auth: {
      async getSession() {
        const data = await serialize(refresh);
        return { data: { session: { user: { id: data.session_id } } } };
      },
      onAuthStateChange() {},
      signOut() { document.querySelector("#demo-exit").requestSubmit(); },
    },
  };
  setInterval(tick, 250);
  setInterval(() => { if (snapshot && !expired) serialize(refresh).catch(() => {}); }, 15_000);
  addEventListener("pageshow", () => { tick(); if (snapshot && !expired) serialize(refresh).catch(() => {}); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tick();
  });
})();
