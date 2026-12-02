export function inventorySeed(now = Date.now()) {
  const baghdadToday = new Date(now + 3 * 3_600_000).toISOString().slice(0, 10);
  const at = (dayShift, hour) => new Date(Date.parse(baghdadToday) + (hour - 3) * 3_600_000 - dayShift * 86_400_000).toISOString();
  const product = ([id, name, buy_price, sell_price, qty, main_qty], i) => ({
    id, name, code: String(7100 + i), buy_price, sell_price, qty, main_qty, image_url: "",
    main_damaged_qty: i === 1 ? 2 : 0, main_worn_qty: 0, shop_damaged_qty: 0, shop_worn_qty: 0,
  });
  const products = [
    ["p-bottle", "قنينة ماء حرارية", 5000, 8500, 16, 40],
    ["p-notebook", "دفتر ملاحظات", 1800, 3500, 26, 70],
    ["p-bag", "حقيبة قماش", 3500, 6000, 3, 24],
    ["p-mug", "كوب سيراميك", 3000, 5500, 12, 32],
    ["p-pen", "علبة أقلام", 2000, 4000, 18, 44],
  ].map(product);
  const customers = [
    { id: "c-palm", name: "مكتبة النخيل", location: "بغداد", phone: "", note: "عميل تجريبي" },
    { id: "c-rose", name: "متجر الورد", location: "البصرة", phone: "", note: "عميل تجريبي" },
    { id: "c-lantern", name: "متجر الفانوس", location: "أربيل", phone: "", note: "عميل تجريبي" },
  ];
  const sales = [];
  const sale_items = [];
  const payments = [];
  const invoices = [
    ["s-101", "c-palm", 0, 8, "p-notebook", 4, 5000],
    ["s-102", "c-rose", 0, 10, "p-mug", 3, 10000],
    ["s-103", null, 1, 14, "p-bottle", 2, 17000],
    ["s-104", "c-lantern", 2, 12, "p-bag", 4, 0],
    ["s-105", null, 4, 18, "p-pen", 3, 12000],
  ];
  for (const [id, customer_id, offset, hour, product_id, qty, paid] of invoices) {
    const { name, sell_price, buy_price } = products.find((item) => item.id === product_id);
    const date = at(offset, hour);
    sales.push({ id, date, customer_id, paid, total: qty * sell_price, discount: 0 });
    sale_items.push({ id: id + "-line", sale_id: id, product_id, name, sell_price, buy_price, qty });
    if (paid) payments.push({ id: id + "-payment", sale_id: id, customer_id, amount: paid, date, note: "دفعة عند البيع" });
  }
  return { products, customers, sales, payments, sale_items, movements: [],
    expenses: [{ id: "e-delivery", date: at(0, 9), name: "نقل بضاعة", amount: 4500 }] };
}
