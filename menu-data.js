// ===== THỰC ĐƠN GỐC — Sisters Tavern & Pizzeria =====
// Giá lưu theo đồng (VND). Admin có thể sửa giá / bật tắt món trong trang admin.

const k = (n) => n * 1000;
const slug = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export const CATEGORIES = [
  { id: 'combo', label: 'Combo trưa' },
  { id: 'banhmy', label: 'Bánh mỳ' },
  { id: 'primi', label: 'Primi' },
  { id: 'steak', label: 'Bò bít tết' },
  { id: 'salad', label: 'Salad' },
  { id: 'pasta', label: 'Pasta' },
  { id: 'pizza', label: 'Pizza' },
  { id: 'extra', label: 'Thêm (Extra)' },
  { id: 'kids', label: 'Kids menu' },
  { id: 'dessert', label: 'Tráng miệng' },
  { id: 'beer', label: 'Bia thủ công' },
  { id: 'drinks', label: 'Nước uống' },
  { id: 'wine', label: 'Rượu vang' },
  { id: 'coffee', label: 'Cà phê' },
];

const one = (id, label, list, required = true) => ({
  id, label, type: 'one', required,
  choices: list.map((c) => (typeof c === 'string' ? { label: c, add: 0 } : c)),
});
const many = (id, label, list) => ({ id, label, type: 'many', required: false, choices: list });

const NOODLE = one('noodle', 'Chọn loại mì', ['Spaghetti', 'Fettucine', 'Spiralli', 'Gnocchi']);
const EXTRAS = many('extras', 'Thêm', [
  { label: 'Rau củ (nấm, ớt chuông, cà tím…)', add: k(20) },
  { label: 'Phô mai', add: k(30) },
  { label: 'Topping (salami, xúc xích, ham, bacon, pepperoni…)', add: k(35) },
  { label: 'Tôm hoặc mực', add: k(45) },
  { label: 'Bò 100g', add: k(60) },
]);
const STEAK_SAUCE = one('sauce', 'Chọn 1 nước sốt (kèm khoai tây chiên)', [
  'Tiêu đen', 'BBQ nhà làm', 'Tỏi & bơ thảo mộc',
  { label: 'Boscaiola – nấm, ba rọi xông khói & kem', add: k(20) },
  { label: 'Kem phô mai xanh', add: k(20) },
]);
const DONENESS = one('done', 'Độ chín', ['Medium rare (50%)', 'Medium (75%)', 'Medium well (90%)', 'Well done (100%)']);
const ADD_CHICKEN = many('chicken', 'Thêm', [{ label: 'Gà nướng', add: k(40) }]);
const pizzaSizes = (m, l) => [{ label: 'M 25cm', price: k(m) }, { label: 'L 30cm', price: k(l) }];

const it = (cat, name, desc, price, extra = {}) => ({
  id: extra.id || slug(cat + '-' + name),
  cat, name, desc,
  price: typeof price === 'number' ? k(price) : null,
  tags: [],
  options: [],
  available: true,
  ...extra,
});

export const DEFAULT_MENU = [
  // COMBO TRƯA (T2–T6 11:00–16:00)
  it('combo', 'Combo trưa 445K', 'Salad (xà lách, cà chua, dưa leo, hành, sốt mù tạt mật ong) + Thịt bò bít tết Mỹ (khoai tây cắt lát nướng & sốt tiêu đen) + BBQ Chicken Pizza', 445, { lunchOnly: true }),

  // BÁNH MỲ
  it('banhmy', 'Bánh mì bơ tỏi', 'Bánh mì nướng, tỏi & bơ thảo mộc', 55),
  it('banhmy', 'Bánh mì Bruschetta', 'Bánh mì nướng, tỏi, cà chua cherry & tương ớt ngọt', 65, { tags: ['spicy'] }),
  it('banhmy', 'Bánh mì phô mai', 'Bánh mì nướng, phô mai, kem chua & mayonnaise', 65),
  it('banhmy', 'Panino', 'Thịt heo xé sợi, salad, phô mai & bánh mì nướng', 95),
  it('banhmy', 'Cheeseburger (Ham bơ gơ)', 'Thịt bò lát, xà lách, cà chua, phô mai, hành tây & sốt BBQ. Kèm khoai tây chiên', 130),

  // PRIMI
  it('primi', 'Khoai tây chiên', 'Sốt kem & tương ớt ngọt', 60),
  it('primi', 'Arancini', 'Cơm viên Ý chiên giòn bọc thịt bò, phô mai & sốt mayo', 75),
  it('primi', 'Xúc xích Arrabbiata', 'Xúc xích nhà làm, ớt & sốt cà chua. Bánh mì nướng', 105),
  it('primi', 'Sườn bò BBQ', 'Sốt BBQ, khoai tây nghiền & sốt thảo mộc', 195),
  it('primi', 'Parmigiana', 'Gà chiên giòn, phô mai, sốt cà chua & pesto', 95, {
    options: [many('fries', 'Thêm', [{ label: 'Khoai tây chiên', add: k(35) }])],
  }),
  it('primi', 'Gà sốt chanh', 'Bạch hoa, chanh, bơ & thì là. Kèm khoai tây chiên', 160),
  it('primi', 'Gà sốt kem nấm', 'Nấm, ba rọi xông khói, hành tây & sốt kem. Kèm khoai tây chiên', 175),
  it('primi', 'Vẹm xanh nướng', 'Vẹm New Zealand', 155, {
    options: [one('sauce', 'Chọn sốt', ['Sốt phô mai', 'Sốt cà chua'])],
  }),

  // BÒ BÍT TẾT
  it('steak', 'Blade Steak – Mỹ', '200gr. Kèm khoai tây chiên', 255, { options: [STEAK_SAUCE, DONENESS] }),
  it('steak', 'Rib Eye – Úc', '200gr. Kèm khoai tây chiên', 395, { options: [STEAK_SAUCE, DONENESS] }),
  it('steak', 'Hokubee Striploin – Úc', 'Kèm khoai tây chiên', null, {
    sizes: [{ label: '200gr', price: k(325) }, { label: '300gr', price: k(465) }],
    options: [STEAK_SAUCE, DONENESS],
  }),

  // SALAD
  it('salad', 'Sisters', 'Xà lách, cà chua, dưa leo, hành, sốt mù tạt mật ong', 85),
  it('salad', 'Caesar', 'Xà lách, ba rọi xông khói, trứng, bánh mỳ nướng vụn & sốt phô mai tỏi', 100, { options: [ADD_CHICKEN] }),
  it('salad', 'Caprese', 'Cà chua tươi, phô mai tươi, quế tây & giấm balsamic', 95),
  it('salad', 'Greek salad', 'Cà chua, dưa chuột, hành tây, ô liu & phô mai feta', 100),

  // PASTA (chọn mì)
  it('pasta', 'Alfredo', 'Sốt kem, bơ, phô mai', 115, { tags: ['v'], options: [NOODLE, ADD_CHICKEN, EXTRAS] }),
  it('pasta', 'Napolitana', 'Cà chua Ý, hành tây, tỏi & thảo mộc', 120, { tags: ['v'], options: [NOODLE, EXTRAS] }),
  it('pasta', 'Pesto', 'Sốt pesto quế tây, kem & cà chua bi', 120, { tags: ['v'], options: [NOODLE, EXTRAS] }),
  it('pasta', 'Boscaiola', 'Nấm, ba rọi xông khói, hành tây & sốt kem', 150, { options: [NOODLE, EXTRAS] }),
  it('pasta', 'Carbonara', 'Thịt ba rọi, trứng, phô mai & tiêu đen', 140, { options: [NOODLE, EXTRAS] }),
  it('pasta', 'Sicilian', 'Cà tím, ô liu, ớt, ricotta & sốt cà chua', 140, { tags: ['v'], options: [NOODLE, EXTRAS] }),
  it('pasta', 'Puttanesca', 'Bạch hoa, cá cơm, ô liu, tỏi & sốt cà chua', 155, { options: [NOODLE, EXTRAS] }),
  it('pasta', 'Sausage Arrabbiata', 'Xúc xích nhà làm, ớt & sốt cà chua', 155, { tags: ['spicy'], options: [NOODLE, EXTRAS] }),
  it('pasta', 'Marinara', 'Mực, tôm, tỏi, ớt & sốt cà chua', 155, { tags: ['spicy'], options: [NOODLE, EXTRAS] }),
  it('pasta', 'Spagnola', 'Tôm, salami cay, ớt nướng & sốt cà chua', 155, { tags: ['spicy'], options: [NOODLE, EXTRAS] }),
  it('pasta', 'Beef Ragu', 'Bò hầm & nước sốt cà chua', 155, { options: [NOODLE, EXTRAS] }),
  it('pasta', 'Stroganoff', 'Thịt bò Mỹ, nấm, hành, tỏi & sốt kem mascapone', 160, { options: [NOODLE, EXTRAS] }),
  it('pasta', 'Pumpkin & Ricotta Ravioli', 'Bí đỏ nghiền, phô mai ricotta, kem & tỏi', 145, { tags: ['v'] }),
  it('pasta', 'Mac & Cheese', 'Nui với sốt phô mai đút lò', 130, { tags: ['v'] }),
  it('pasta', 'Fusilli al Forno', 'Nui đút lò với thịt ba rọi, phô mai mozzarella tươi & sốt cà chua', 165),

  // PIZZA (sốt cà chua & phô mai, M 25cm / L 30cm)
  it('pizza', 'Margherita', 'Sốt cà chua Ý, phô mai tươi & lá quế tây tươi', null, { tags: ['v'], sizes: pizzaSizes(165, 220), options: [EXTRAS] }),
  it('pizza', 'Pepperoni', 'Xúc xích bò, hành tím', null, { sizes: pizzaSizes(170, 225), options: [EXTRAS] }),
  it('pizza', 'Formaggio', 'Phô mai tươi, camembert, parmesan và phô mai đặc biệt', null, { tags: ['v'], sizes: pizzaSizes(175, 230), options: [EXTRAS] }),
  it('pizza', 'Diavola', 'Xúc xích Pháp, ớt, ô liu & phô mai tươi', null, { tags: ['spicy'], sizes: pizzaSizes(180, 235), options: [EXTRAS] }),
  it('pizza', 'Hawaiian', 'Giăm bông & thơm', null, { sizes: pizzaSizes(180, 235), options: [EXTRAS] }),
  it('pizza', 'Giapponese', 'Gà, sốt teriyaki, bí đỏ nướng & hành tây caramel', null, { sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'BBQ Chicken', 'Thịt gà, sốt BBQ, cà chua nướng & phô mai hun khói', null, { sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'Sweet Chilli Chicken', 'Gà sốt ớt ngọt, ớt chuông nướng & paprika', null, { tags: ['spicy'], sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'Napoli', 'Bạch hoa, cá cơm, ô liu & tỏi tươi', null, { sizes: pizzaSizes(175, 230), options: [EXTRAS] }),
  it('pizza', 'Truffle Hunter', 'Nấm, thịt ba rọi, phô mai xông khói, hành tây & dầu nấm đặc biệt', null, { sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'Seafood Marinara', 'Tôm, mực, ớt, tỏi & sốt cải bó xôi', null, { sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'Messicano', 'Ớt jalapeno, ớt chuông, thịt heo xé sợi & gà cay', null, { tags: ['spicy'], sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'Carnoso', 'Xúc xích bò, thịt xông khói, gà', null, { sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'Abbondanza', 'Pizza thập cẩm (gà, heo, thịt nguội, ớt chuông, bí đỏ nướng…)', null, { sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'Con Heo Mập', 'Thịt heo xé sợi, thịt ba rọi, xúc xích Pháp & phô mai camembert', null, { sizes: pizzaSizes(195, 245), options: [EXTRAS] }),
  it('pizza', 'Italian Sausage', 'Xúc xích nhà làm, ớt jalapeno, phô mai hun khói & cà chua nướng', null, { tags: ['spicy'], sizes: pizzaSizes(195, 245), options: [EXTRAS] }),
  it('pizza', 'Blu Manzo', 'Thịt bò Úc, hành caramel & phô mai Pháp', null, { sizes: pizzaSizes(185, 240), options: [EXTRAS] }),
  it('pizza', 'Speziato', 'Bò hầm, ớt ngọt, ricotta & ớt jalapeno', null, { tags: ['spicy', 'spicy'], sizes: pizzaSizes(195, 245), options: [EXTRAS] }),
  it('pizza', 'Calzone – "Pizza Pie"', 'Xúc xích Ý, phô mai ricotta, ô liu, hành tím & cà chua', 190),

  // EXTRA
  it('extra', 'Thêm rau củ', 'Nấm, ớt chuông, cà tím…', 20),
  it('extra', 'Thêm phô mai', '', 30),
  it('extra', 'Thêm topping', 'Salami, xúc xích, ham, bacon, pepperoni…', 35),
  it('extra', 'Thêm tôm hoặc mực', '', 45),
  it('extra', 'Thêm bò 100gr', '', 60),

  // KIDS (trẻ dưới 10 tuổi)
  it('kids', 'Kids Mac & Cheese', 'Nui sốt phô mai cheddar', 75, { tags: ['v'] }),
  it('kids', 'Kids Chips', 'Khoai tây chiên', 35, { tags: ['v'] }),
  it('kids', 'Kids Napolitana', 'Nui, cà chua Ý, hành tây, tỏi & thảo mộc', 65, { tags: ['v'] }),

  // DESSERT
  it('dessert', 'Chocolate Brownie', 'Bánh socola – giá mỗi miếng', 25),
  it('dessert', 'Homemade Gelato (kem)', 'Kem Jolly Gelato – giá mỗi viên, hỏi nhân viên vị hôm nay', 30),

  // BIA THỦ CÔNG
  // Ghi chú: menu in giá theo khoảng (80K–110K…), giá từng loại dưới đây là ước lượng — admin kiểm lại.
  it('beer', 'Bia tươi Czech Pilsner 5%', 'Draft 350ml', 90),
  it('beer', 'Bia tươi IPA tháng này 7.5%', 'Draft 350ml', 100),
  it('beer', 'Heart of Darkness – Czech Pilsner', 'Saigon', 80),
  it('beer', 'Heart of Darkness – Dream Alone Pale Ale', 'Saigon', 95),
  it('beer', "Heart of Darkness – Kurtz's Insane IPA", 'Saigon', 110),
  it('beer', '7 Bridges – Beach Blonde Ale', 'Đà Nẵng', 100),
  it('beer', '7 Bridges – Sunset Fruit Wheat', 'Đà Nẵng', 100),
  it('beer', '7 Bridges – Son Tra Haze', 'Đà Nẵng', 110),
  it('beer', '7 Bridges – Dragon IPA', 'Đà Nẵng', 110),
  it('beer', 'East West – Pacific Pilsner', 'Saigon', 90),
  it('beer', 'East West – Summer Hefeweizen', 'Saigon', 90),
  it('beer', 'East West – Pale Ale', 'Saigon', 100),
  it('beer', 'East West – Far East IPA', 'Saigon', 100),
  it('beer', 'Dalat Cider', '', 75, { options: [one('flavor', 'Chọn vị', ['Berries', 'Apple', 'Pineapple'])] }),
  it('beer', 'Homemade Ginger Beer', '', 40),
  it('beer', 'Lowen Pilsner', '', 25),
  it('beer', 'Heineken', '', 40),

  // NƯỚC UỐNG
  it('drinks', 'Nước ép tươi', '', 45, { options: [one('flavor', 'Chọn loại', ['Dừa tươi', 'Cam', 'Dưa hấu', 'Thơm'])] }),
  it('drinks', 'Lemon, Lime & Soda', 'Sprite & chanh tươi', 35),
  it('drinks', 'Nước suối', '', 10),
  it('drinks', 'Nước ngọt lon', '', 25, { options: [one('flavor', 'Chọn loại', ['Coca Cola', 'Coke Zero', 'Sprite', 'Soda water'])] }),
  it('drinks', 'Fruit Soda', '', 40, { options: [one('flavor', 'Chọn vị', ['Blueberry', 'Raspberry', 'Chanh dây', 'Kiwi'])] }),

  // RƯỢU VANG
  it('wine', "Chilean 'House' Wine", '', null, {
    sizes: [{ label: 'Ly', price: k(105) }, { label: 'Chai', price: k(490) }],
    options: [one('grape', 'Chọn loại', ['Sauvignon Blanc', 'Cabernet Sauvignon'])],
  }),
  it('wine', 'Australian Wine', 'Chai', 490, {
    options: [one('grape', 'Chọn loại', ['Woolshed – Sauvignon Blanc', 'Woolshed – Chardonnay', 'Woolshed – Merlot', "Deakin Estate 'Artisan's Blend' – Shiraz Viognier"])],
  }),
  it('wine', "New Zealand – Alan Scott 'Marlborough' Sauvignon Blanc", 'Chai', 800),
  it('wine', 'Woodstock McLaren Vale Shiraz', 'Chai – Premium Australian Shiraz', 1100),

  // CÀ PHÊ
  it('coffee', 'Cà phê Việt Nam', '', 35),
  it('coffee', 'Italian Espresso', '', 45),
];
