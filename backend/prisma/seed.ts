/**
 * Seeds a coherent single-property dataset. Reference data (property, rooms,
 * rates, staff, settings) is upserted and safe to re-run. Operational demo data
 * (guests, reservations, payments, tasks) is only generated when no reservations
 * exist yet; set SEED_DEMO=false to skip it.
 *
 * Demo staff log in with password `password123`.
 */
import { PrismaClient, Prisma, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DEFAULT_ROLE_PERMISSIONS } from '../src/config/permissions';

const prisma = new PrismaClient();
const DAY = 86_400_000;
const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1600&q=80`;

const today = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date())}T00:00:00Z`);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const ref = (prefix: string, i: number) => `${prefix}-${today.toISOString().slice(2, 10).replace(/-/g, '')}-${String(i).padStart(4, '0')}D`;
const r2 = (n: number) => Math.round(n * 100) / 100;

async function findOrCreate<T>(find: () => Promise<T | null>, create: () => Promise<T>): Promise<T> {
  return (await find()) ?? create();
}

async function main() {
  console.log('Seeding database...');
  const passwordHash = await bcrypt.hash('password123', 12);

  // ---------------------------------------------------------------- property
  const property = await prisma.property.upsert({
    where: { slug: 'grand-resort' },
    update: {},
    create: {
      name: 'Grand Resort & Spa',
      slug: 'grand-resort',
      description: 'A barefoot-luxury beachfront resort on the white sands of Station 1, Boracay — 24 rooms, suites and a private villa, an infinity pool facing the Sibuyan Sea, and a spa rooted in Filipino hilot traditions.',
      address: 'Station 1, White Beach Path',
      city: 'Boracay, Malay, Aklan',
      country: 'Philippines',
      postalCode: '5608',
      phone: '+63 36 288 1234',
      email: 'reservations@grandresort.ph',
      website: 'https://grandresort.ph',
      latitude: 11.9674,
      longitude: 121.9248,
      timezone: 'Asia/Manila',
      currency: 'PHP',
      checkInTime: '14:00',
      checkOutTime: '12:00',
    },
  });

  const building = await findOrCreate(
    () => prisma.building.findFirst({ where: { propertyId: property.id, name: 'Main Building' } }),
    () => prisma.building.create({ data: { propertyId: property.id, name: 'Main Building', description: 'Beachfront main wing', floorCount: 4 } }),
  );
  const floors = await Promise.all([1, 2, 3, 4].map(number =>
    prisma.floor.upsert({
      where: { buildingId_number: { buildingId: building.id, number } },
      update: {},
      create: { buildingId: building.id, number, name: `Level ${number}` },
    })
  ));

  // ---------------------------------------------------------------- staff
  const staff: Array<{ email: string; firstName: string; lastName: string; role: UserRole }> = [
    { email: 'admin@grandresort.com', firstName: 'Andrea', lastName: 'Villanueva', role: 'SUPER_ADMIN' },
    { email: 'gm@grandresort.com', firstName: 'Miguel', lastName: 'Santos', role: 'GENERAL_MANAGER' },
    { email: 'reservations@grandresort.com', firstName: 'Carla', lastName: 'Reyes', role: 'RESERVATION_OFFICER' },
    { email: 'frontdesk@grandresort.com', firstName: 'Paolo', lastName: 'Cruz', role: 'RECEPTIONIST' },
    { email: 'housekeeping@grandresort.com', firstName: 'Liza', lastName: 'Mendoza', role: 'HOUSEKEEPING_STAFF' },
    { email: 'housekeeping2@grandresort.com', firstName: 'Ramon', lastName: 'Bautista', role: 'HOUSEKEEPING_STAFF' },
    { email: 'maintenance@grandresort.com', firstName: 'Jun', lastName: 'Garcia', role: 'MAINTENANCE_STAFF' },
    { email: 'accounts@grandresort.com', firstName: 'Teresa', lastName: 'Lim', role: 'ACCOUNTANT' },
    { email: 'marketing@grandresort.com', firstName: 'Bea', lastName: 'Aquino', role: 'MARKETING_STAFF' },
  ];
  const users: Record<string, { id: string }> = {};
  for (const s of staff) {
    users[s.email] = await prisma.user.upsert({
      where: { email: s.email },
      update: {},
      create: { ...s, passwordHash, isActive: true, emailVerified: true },
    });
  }
  const admin = users['admin@grandresort.com'];
  const frontDesk = users['frontdesk@grandresort.com'];
  const resOfficer = users['reservations@grandresort.com'];

  // Role permissions are reset to the defaults on every seed run.
  await prisma.rolePermission.deleteMany({});
  await prisma.rolePermission.createMany({
    data: Object.entries(DEFAULT_ROLE_PERMISSIONS).flatMap(([role, perms]) =>
      perms.map(p => {
        const [resource, action] = p.split(':');
        return { role: role as UserRole, resource, action: action as any };
      })
    ),
    skipDuplicates: true,
  });

  // ---------------------------------------------------------------- room types
  const roomTypeDefs = [
    {
      code: 'GDN', name: 'Garden Deluxe', sortOrder: 1, capacityAdults: 2, capacityChildren: 1, maxOccupancy: 3,
      bedConfiguration: '1 King or 2 Twin', sizeSqm: 38, baseRate: 8500, weekendRate: 10200,
      description: 'A calm retreat opening onto the tropical garden — rattan and capiz details, a rain shower and a private lanai shaded by frangipani.',
      amenities: ['Air Conditioning', 'High-speed WiFi', 'Rain Shower', 'Private Lanai', 'Mini Bar', 'Nespresso Machine', 'In-room Safe', 'Smart TV'],
      images: [img('photo-1631049307264-da0ec9d70304'), img('photo-1559599238-308793637427')],
    },
    {
      code: 'OCN', name: 'Ocean Deluxe', sortOrder: 2, capacityAdults: 2, capacityChildren: 1, maxOccupancy: 3,
      bedConfiguration: '1 King Bed', sizeSqm: 45, baseRate: 12000, weekendRate: 15000,
      description: 'Floor-to-ceiling glass framing the Sibuyan Sea, a deep soaking tub and a balcony made for Boracay sunsets.',
      amenities: ['Ocean View', 'Balcony', 'Soaking Tub', 'Air Conditioning', 'High-speed WiFi', 'Mini Bar', 'Nespresso Machine', 'Bathrobes & Slippers'],
      images: [img('photo-1582719478250-c89cae4dc85b'), img('photo-1590490360182-c33d57733427')],
    },
    {
      code: 'STE', name: 'Junior Suite', sortOrder: 3, capacityAdults: 2, capacityChildren: 2, maxOccupancy: 4,
      bedConfiguration: '1 King + Sofa Bed', sizeSqm: 65, baseRate: 18000, weekendRate: 22000,
      description: 'A separate living room, a walk-in rain shower and a wraparound terrace — space for families or anyone who likes to spread out.',
      amenities: ['Ocean View', 'Separate Living Area', 'Wraparound Terrace', 'Walk-in Shower', 'Bathtub', 'Mini Bar', 'Evening Turndown', 'Smart TV'],
      images: [img('photo-1578683010236-d716f9a3f461'), img('photo-1611892440504-42a792e24d32')],
    },
    {
      code: 'VIL', name: 'Beachfront Pool Villa', sortOrder: 4, capacityAdults: 4, capacityChildren: 2, maxOccupancy: 6,
      bedConfiguration: '2 King Beds + Daybed', sizeSqm: 140, baseRate: 45000, weekendRate: 52000,
      description: 'Our signature villa steps from the sand: a private plunge pool, open-air bathroom, outdoor sala and a dedicated butler.',
      amenities: ['Private Plunge Pool', 'Beach Access', 'Butler Service', 'Outdoor Sala', 'Open-air Bathroom', 'Kitchenette', 'Airport Transfers', 'Daily Breakfast'],
      images: [img('photo-1596394516093-501ba68a0ba6'), img('photo-1566073771259-6a8506099945')],
    },
  ];
  const roomTypes = [];
  for (const rt of roomTypeDefs) {
    roomTypes.push(await prisma.roomType.upsert({
      where: { propertyId_code: { propertyId: property.id, code: rt.code } },
      update: { images: rt.images, description: rt.description, amenities: rt.amenities },
      create: { propertyId: property.id, ...rt },
    }));
  }
  const [garden, ocean, suite, villa] = roomTypes;

  // 24 rooms: floors 1–4 × 6, villas on the ground floor.
  const layout: Array<[number, number, typeof garden]> = [];
  for (const f of [1, 2, 3, 4]) {
    for (let n = 1; n <= 6; n++) {
      let type = garden;
      if (f === 1 && n >= 5) type = villa;
      else if (f >= 3 && n >= 5) type = suite;
      else if (f >= 2 && n >= 3) type = ocean;
      layout.push([f, n, type]);
    }
  }
  for (const [f, n, type] of layout) {
    const number = `${f}0${n}`;
    await prisma.room.upsert({
      where: { propertyId_number: { propertyId: property.id, number } },
      update: {},
      create: {
        propertyId: property.id, roomTypeId: type.id, buildingId: building.id, floorId: floors[f - 1].id,
        number, capacity: type.maxOccupancy, status: 'AVAILABLE',
      },
    });
  }

  // ---------------------------------------------------------------- rates
  for (const rt of roomTypes) {
    await prisma.ratePlan.upsert({
      where: { roomTypeId_code: { roomTypeId: rt.id, code: 'BB' } },
      update: {},
      create: {
        roomTypeId: rt.id, code: 'BB', name: 'Bed & Breakfast',
        description: 'Daily breakfast for two at Kusina by the Sea',
        baseRate: Number(rt.baseRate) + 1500, weekendRate: rt.weekendRate ? Number(rt.weekendRate) + 1500 : null,
        minStay: 1, cancellationPolicy: 'Free cancellation up to 48 hours before arrival',
      },
    });
    await prisma.ratePlan.upsert({
      where: { roomTypeId_code: { roomTypeId: rt.id, code: 'NRF' } },
      update: {},
      create: {
        roomTypeId: rt.id, code: 'NRF', name: 'Advance Saver (Non-refundable)',
        description: 'Save 12% when you prepay in full',
        baseRate: r2(Number(rt.baseRate) * 0.88), weekendRate: rt.weekendRate ? r2(Number(rt.weekendRate) * 0.88) : null,
        minStay: 2, cancellationPolicy: 'Non-refundable',
      },
    });
    const year = today.getUTCFullYear();
    await findOrCreate(
      () => prisma.seasonalRate.findFirst({ where: { roomTypeId: rt.id, name: 'Holiday Peak' } }),
      () => prisma.seasonalRate.create({
        data: {
          roomTypeId: rt.id, name: 'Holiday Peak',
          startDate: new Date(Date.UTC(year, 11, 20)), endDate: new Date(Date.UTC(year + 1, 0, 5)),
          rate: r2(Number(rt.baseRate) * 1.35), minStay: 3,
        },
      }),
    );
  }

  // ---------------------------------------------------------------- settings
  const settings: Array<[string, string, boolean]> = [
    ['hotel_name', 'Grand Resort & Spa', true],
    ['hotel_tagline', 'Barefoot luxury on Boracay’s White Beach', true],
    ['check_in_time', '14:00', true],
    ['check_out_time', '12:00', true],
    ['cancellation_policy', 'Free cancellation up to 48 hours before arrival. Later cancellations are charged one night.', true],
    ['children_policy', 'Children under 7 stay free using existing bedding.', true],
    ['pet_policy', 'We love animals, but pets are not permitted on property.', true],
    ['payment_methods', 'Cash, Visa / Mastercard, GCash, Maya, Bank Transfer', true],
    ['currency', 'PHP', true],
    ['timezone', 'Asia/Manila', false],
    ['vat_rate', '12', false],
    ['service_charge_rate', '10', false],
    ['down_payment_percent', '30', false],
    ['quotation_validity_days', '7', false],
  ];
  for (const [key, value, isPublic] of settings) {
    await prisma.hotelSetting.upsert({
      where: { propertyId_key: { propertyId: property.id, key } },
      update: {},
      create: { propertyId: property.id, key, value, isPublic },
    });
  }

  // ---------------------------------------------------------------- promotions
  const promoDefs = [
    { code: 'EARLYBIRD', name: 'Early Bird 15%', description: 'Plan ahead and save 15% on stays of two nights or more.', discountType: 'PERCENTAGE', discountValue: 15, minStay: 2 },
    { code: 'STAYLONG', name: 'Island Time — Stay 5, Save 20%', description: 'Slow down: five nights or more earns 20% off the room rate.', discountType: 'PERCENTAGE', discountValue: 20, minStay: 5 },
    { code: 'HONEYMOON', name: 'Honeymoon Escape', description: '₱5,000 off three nights or more in a Junior Suite, with sparkling wine on arrival.', discountType: 'FIXED', discountValue: 5000, minStay: 3, roomTypeId: suite.id },
  ];
  for (const p of promoDefs) {
    await prisma.promotion.upsert({
      where: { code: p.code },
      update: {},
      create: { ...p, startDate: addDays(today, -30), endDate: addDays(today, 365) },
    });
  }

  // ---------------------------------------------------------------- F&B and inventory
  const menu: Record<string, Array<[string, string, number, Partial<Prisma.RestaurantItemCreateManyInput>?]>> = {
    Breakfast: [['Silog Platter', 'Garlic rice, fried egg, choice of tapa, tocino or longganisa', 650], ['Tropical Fruit Bowl', 'Mango, papaya, pineapple, calamansi honey', 420, { isVegetarian: true, isVegan: true }]],
    'All-day Dining': [['Chicken Inasal', 'Bacolod-style grilled chicken, atchara, garlic rice', 780], ['Kinilaw na Tanigue', 'Spanish mackerel cured in coconut vinegar', 690], ['Vegetable Kare-Kare', 'Peanut stew, bagoong on the side', 620, { isVegetarian: true }]],
    Dinner: [['Grilled Lapu-Lapu', 'Whole grouper, mango salsa, ensaladang talong', 1850], ['Wagyu Bistek', 'Calamansi-soy wagyu, onion rings, sautéed greens', 2650]],
    Drinks: [['Fresh Mango Shake', 'Guimaras mangoes', 280, { isVegetarian: true, isVegan: true }], ['Calamansi Mojito', 'White rum, calamansi, mint', 420]],
  };
  let order = 1;
  for (const [catName, items] of Object.entries(menu)) {
    const cat = await findOrCreate(
      () => prisma.restaurantCategory.findFirst({ where: { propertyId: property.id, name: catName } }),
      () => prisma.restaurantCategory.create({ data: { propertyId: property.id, name: catName, sortOrder: order++ } }),
    );
    for (const [name, description, price, extra] of items) {
      await findOrCreate(
        () => prisma.restaurantItem.findFirst({ where: { categoryId: cat.id, name } }),
        () => prisma.restaurantItem.create({ data: { propertyId: property.id, categoryId: cat.id, name, description, price, prepTimeMins: 15, ...extra } }),
      );
    }
  }

  const supplier = await findOrCreate(
    () => prisma.supplier.findFirst({ where: { propertyId: property.id, name: 'Visayas Hotel Supply Co.' } }),
    () => prisma.supplier.create({ data: { propertyId: property.id, name: 'Visayas Hotel Supply Co.', contactPerson: 'Rosa Dela Cruz', email: 'orders@visayassupply.ph', phone: '+63 33 320 4455', paymentTerms: 'Net 30' } }),
  );
  const stock: Record<string, Array<[string, string, string, number, number, number]>> = {
    Linens: [['Bath Towel', 'LIN-BT-001', 'pcs', 180, 220, 80], ['King Bed Sheet Set', 'LIN-BS-001', 'sets', 950, 26, 30]],
    'Guest Amenities': [['Coconut Shampoo 30ml', 'AMN-SH-001', 'pcs', 22, 900, 300], ['Calamansi Body Wash 30ml', 'AMN-BW-001', 'pcs', 22, 240, 300]],
    'Cleaning Supplies': [['All-purpose Cleaner', 'CLN-AP-001', 'liters', 120, 40, 15]],
    'Food & Beverage': [['Barako Coffee Beans', 'FNB-CF-001', 'kg', 520, 8, 10]],
  };
  for (const [catName, items] of Object.entries(stock)) {
    const cat = await findOrCreate(
      () => prisma.inventoryCategory.findFirst({ where: { propertyId: property.id, name: catName } }),
      () => prisma.inventoryCategory.create({ data: { propertyId: property.id, name: catName } }),
    );
    for (const [name, sku, unit, cost, current, reorder] of items) {
      await prisma.inventoryItem.upsert({
        where: { propertyId_sku: { propertyId: property.id, sku } },
        update: {},
        create: {
          propertyId: property.id, categoryId: cat.id, supplierId: supplier.id, name, sku, unit,
          costPrice: cost, currentStock: current, minStock: Math.round(reorder * 0.6), reorderPoint: reorder,
        },
      });
    }
  }

  // ---------------------------------------------------------------- demo operations
  const existingReservations = await prisma.reservation.count();
  if (process.env.SEED_DEMO === 'false' || existingReservations > 0) {
    console.log(existingReservations > 0 ? 'Reservations exist — skipping demo operations.' : 'SEED_DEMO=false — skipping demo operations.');
    console.log('Done.');
    return;
  }

  const guestDefs: Array<[string, string, string, string, string, 'REGULAR' | 'VIP' | 'CORPORATE' | 'LOYALTY_MEMBER']> = [
    ['Isabel', 'Ramos', 'isabel.ramos@example.com', '+63 917 555 0101', 'Philippines', 'VIP'],
    ['Daniel', 'Tan', 'daniel.tan@example.com', '+65 9123 4567', 'Singapore', 'REGULAR'],
    ['Hannah', 'Kim', 'hannah.kim@example.com', '+82 10 5555 0199', 'South Korea', 'REGULAR'],
    ['Marco', 'De Leon', 'marco.deleon@example.com', '+63 918 555 0123', 'Philippines', 'CORPORATE'],
    ['Sophie', 'Laurent', 'sophie.laurent@example.com', '+33 6 55 55 01 44', 'France', 'REGULAR'],
    ['Kenji', 'Watanabe', 'kenji.watanabe@example.com', '+81 90 5555 0155', 'Japan', 'LOYALTY_MEMBER'],
    ['Patricia', 'Uy', 'patricia.uy@example.com', '+63 919 555 0166', 'Philippines', 'REGULAR'],
    ['Liam', "O'Connor", 'liam.oconnor@example.com', '+61 412 555 017', 'Australia', 'REGULAR'],
    ['Aisha', 'Rahman', 'aisha.rahman@example.com', '+60 12 555 0188', 'Malaysia', 'VIP'],
    ['Jose', 'Mercado', 'jose.mercado@example.com', '+63 920 555 0199', 'Philippines', 'REGULAR'],
    ['Emily', 'Chen', 'emily.chen@example.com', '+1 415 555 0110', 'United States', 'REGULAR'],
    ['Rafael', 'Domingo', 'rafael.domingo@example.com', '+63 921 555 0121', 'Philippines', 'LOYALTY_MEMBER'],
  ];
  const guests = [];
  for (const [firstName, lastName, email, phone, country, classification] of guestDefs) {
    guests.push(await prisma.guest.create({ data: { firstName, lastName, email, phone, country, classification, marketingConsent: true } }));
  }

  const allRooms = await prisma.room.findMany({ where: { propertyId: property.id }, include: { roomType: true }, orderBy: { number: 'asc' } });
  const roomsOf = (typeId: string) => allRooms.filter(r => r.roomTypeId === typeId);
  const busy = new Map<string, Array<[number, number]>>();
  const pickRoom = (typeId: string, from: Date, to: Date) => {
    for (const r of roomsOf(typeId)) {
      const spans = busy.get(r.id) ?? [];
      if (spans.every(([a, b]) => to.getTime() <= a || from.getTime() >= b)) {
        busy.set(r.id, [...spans, [from.getTime(), to.getTime()]]);
        return r;
      }
    }
    return null;
  };
  const vat = 12, svc = 10;
  const price = (type: typeof garden, from: Date, nights: number) => {
    let sub = 0;
    for (let i = 0; i < nights; i++) {
      const d = addDays(from, i);
      sub += [5, 6].includes(d.getUTCDay()) && type.weekendRate ? Number(type.weekendRate) : Number(type.baseRate);
    }
    return { subtotal: sub, taxes: r2(sub * vat / 100), fees: r2(sub * svc / 100), total: r2(sub * (1 + (vat + svc) / 100)) };
  };

  // [guestIdx, type, startOffset, nights, kind, source]
  type Kind = 'past' | 'inhouse' | 'arrival' | 'departure' | 'future' | 'pending' | 'cancelled';
  const plan: Array<[number, typeof garden, number, number, Kind, string]> = [];
  const sources = ['DIRECT', 'WEBSITE', 'OTA', 'PHONE', 'CORPORATE', 'WALK_IN'];
  // Past 60 days of history: a steady flow of 2–4 night stays.
  for (let d = -60, i = 0; d < -2; d += 2, i++) {
    const type = [garden, ocean, ocean, suite, garden, villa][i % 6];
    plan.push([i % guests.length, type, d, 2 + (i % 3), 'past', sources[i % sources.length]]);
    if (i % 2 === 0) plan.push([(i + 5) % guests.length, [ocean, garden, suite][i % 3], d + 1, 3, 'past', sources[(i + 2) % sources.length]]);
  }
  plan.push([0, villa, -2, 5, 'inhouse', 'DIRECT'], [3, ocean, -1, 3, 'inhouse', 'CORPORATE'], [5, suite, -3, 4, 'inhouse', 'WEBSITE'], [7, garden, -2, 2, 'departure', 'OTA']);
  plan.push([1, ocean, 0, 3, 'arrival', 'WEBSITE'], [8, suite, 0, 4, 'arrival', 'DIRECT'], [10, garden, 0, 2, 'pending', 'PHONE']);
  for (let d = 2, i = 0; d < 45; d += 3, i++) plan.push([(i + 2) % guests.length, [garden, ocean, suite, ocean, villa][i % 5], d, 2 + (i % 4), i % 4 === 3 ? 'pending' : 'future', sources[(i + 1) % sources.length]]);
  plan.push([6, ocean, 10, 3, 'cancelled', 'OTA'], [11, garden, 20, 2, 'cancelled', 'WEBSITE']);

  let n = 1;
  for (const [gi, type, offset, nights, kind, source] of plan) {
    const checkIn = addDays(today, offset);
    const checkOut = addDays(checkIn, nights);
    const room = pickRoom(type.id, checkIn, checkOut);
    if (!room) continue;
    const guest = guests[gi];
    const p = price(type, checkIn, nights);
    const status = { past: 'CHECKED_OUT', inhouse: 'CHECKED_IN', departure: 'CHECKED_IN', arrival: 'CONFIRMED', future: 'CONFIRMED', pending: 'PENDING_PAYMENT', cancelled: 'CANCELLED' }[kind] as any;
    const leadDays = 7 + (n % 30);
    const created = new Date(Math.min(addDays(checkIn, -leadDays).getTime(), addDays(today, -(1 + (n % 12))).getTime()));
    const paid = kind === 'past' ? p.total : ['inhouse', 'departure', 'arrival', 'future'].includes(kind) ? r2(p.total * 0.3) : 0;

    const res = await prisma.reservation.create({
      data: {
        reference: ref('RES', n), guestId: guest.id, propertyId: property.id, status, source,
        checkInDate: checkIn, checkOutDate: checkOut, adults: Math.min(2, type.capacityAdults), children: kind === 'arrival' && type.id === suite.id ? 1 : 0, rooms: 1,
        ...p, currency: 'PHP', paidAmount: paid, balanceAmount: kind === 'cancelled' ? 0 : r2(p.total - paid),
        paymentStatus: paid >= p.total ? 'COMPLETED' : paid > 0 ? 'PARTIAL' : 'PENDING',
        createdAt: created, createdById: kind === 'pending' ? frontDesk.id : resOfficer.id,
        confirmedAt: status !== 'PENDING_PAYMENT' && kind !== 'cancelled' ? addDays(created, 1) : null,
        checkedInAt: ['past', 'inhouse', 'departure'].includes(kind) ? new Date(checkIn.getTime() + 15 * 3600_000) : null,
        checkedOutAt: kind === 'past' ? new Date(checkOut.getTime() + 11 * 3600_000) : null,
        cancelledAt: kind === 'cancelled' ? addDays(today, -1) : null,
        cancellationReason: kind === 'cancelled' ? 'Change of travel plans' : null,
        guests: { create: { guestId: guest.id, isPrimary: true } },
        roomAssignments: {
          create: {
            roomId: room.id, isPrimary: true, assignedBy: resOfficer.id,
            checkedInAt: ['past', 'inhouse', 'departure'].includes(kind) ? new Date(checkIn.getTime() + 15 * 3600_000) : null,
            checkedOutAt: kind === 'past' ? new Date(checkOut.getTime() + 11 * 3600_000) : null,
          },
        },
      },
    });

    if (paid > 0) {
      const deposit = r2(p.total * 0.3);
      await prisma.payment.create({
        data: {
          reference: ref('PAY', n * 2), reservationId: res.id, amount: deposit, method: ['GCASH', 'CARD', 'BANK_TRANSFER', 'MAYA'][n % 4] as any,
          type: 'DOWN_PAYMENT', status: 'COMPLETED', processedAt: addDays(created, 1), createdAt: addDays(created, 1), description: 'Booking deposit',
        },
      });
      if (kind === 'past') {
        await prisma.payment.create({
          data: {
            reference: ref('PAY', n * 2 + 1), reservationId: res.id, amount: r2(p.total - deposit), method: ['CASH', 'CARD'][n % 2] as any,
            type: 'BALANCE_PAYMENT', status: 'COMPLETED', processedAt: new Date(checkOut.getTime() + 10 * 3600_000), createdAt: new Date(checkOut.getTime() + 10 * 3600_000),
            description: 'Balance settled at check-out',
          },
        });
        await prisma.invoice.create({
          data: {
            reference: ref('INV', n), reservationId: res.id, type: 'FINAL', subtotal: p.subtotal, taxes: p.taxes, fees: p.fees, discount: 0, total: p.total,
            status: 'PAID', issuedAt: checkOut, dueDate: checkOut, paidAt: checkOut,
            items: { create: [
              { description: `${type.name} – ${nights} night(s)`, quantity: nights, unitPrice: r2(p.subtotal / nights), total: p.subtotal },
              { description: 'Service charge', quantity: 1, unitPrice: p.fees, total: p.fees },
              { description: 'VAT', quantity: 1, unitPrice: p.taxes, total: p.taxes },
            ] },
          },
        });
        await prisma.guest.update({ where: { id: guest.id }, data: { totalStays: { increment: 1 }, totalSpent: { increment: p.total }, lastStayAt: checkOut } });
      }
    }
    if (['inhouse', 'departure'].includes(kind)) await prisma.room.update({ where: { id: room.id }, data: { status: 'OCCUPIED' } });
    if (['arrival', 'pending'].includes(kind) && offset === 0) await prisma.room.update({ where: { id: room.id }, data: { status: 'RESERVED' } });
    n++;
  }

  // Housekeeping: two rooms turning over from this morning's departures, one inspected.
  const vacant = await prisma.room.findMany({ where: { propertyId: property.id, status: 'AVAILABLE', roomTypeId: { not: villa.id } }, take: 4, orderBy: { number: 'desc' } });
  const [hk1, hk2] = [users['housekeeping@grandresort.com'], users['housekeeping2@grandresort.com']];
  if (vacant[0]) {
    await prisma.room.update({ where: { id: vacant[0].id }, data: { status: 'CLEANING' } });
    await prisma.housekeepingTask.create({ data: { roomId: vacant[0].id, status: 'CLEANING', priority: 2, assignedToId: hk1.id, assignedAt: new Date(), startedAt: new Date(Date.now() - 20 * 60000), notes: 'Departure clean', checklist: { type: 'DEPARTURE' } } });
  }
  if (vacant[1]) {
    await prisma.room.update({ where: { id: vacant[1].id }, data: { status: 'CLEANING' } });
    await prisma.housekeepingTask.create({ data: { roomId: vacant[1].id, status: 'DIRTY', priority: 2, notes: 'Departure clean', checklist: { type: 'DEPARTURE' } } });
  }
  if (vacant[2]) {
    await prisma.room.update({ where: { id: vacant[2].id }, data: { status: 'CLEANING' } });
    await prisma.housekeepingTask.create({ data: { roomId: vacant[2].id, status: 'INSPECTION', priority: 1, assignedToId: hk2.id, assignedAt: new Date(), startedAt: new Date(Date.now() - 70 * 60000), completedAt: new Date(Date.now() - 25 * 60000), notes: 'Departure clean' } });
  }

  // Maintenance: one room out of service, one guest-room request, one facility job.
  const maint = users['maintenance@grandresort.com'];
  if (vacant[3]) {
    await prisma.room.update({ where: { id: vacant[3].id }, data: { status: 'MAINTENANCE' } });
    await prisma.maintenanceTask.create({ data: { roomId: vacant[3].id, title: 'Aircon not cooling', description: 'Split-type unit blowing warm air; compressor suspected.', category: 'HVAC', priority: 'HIGH', status: 'IN_PROGRESS', assignedToId: maint.id, reportedById: hk1.id, estimatedCost: 6500, startedAt: new Date(), images: [] } });
  }
  const occupiedRoom = await prisma.room.findFirst({ where: { propertyId: property.id, status: 'OCCUPIED' } });
  if (occupiedRoom) {
    await prisma.maintenanceTask.create({ data: { roomId: occupiedRoom.id, title: 'Bathroom faucet dripping', description: 'Guest reported a slow drip from the vanity tap.', category: 'PLUMBING', priority: 'MEDIUM', status: 'OPEN', reportedById: frontDesk.id, images: [] } });
  }
  await prisma.maintenanceTask.create({ data: { title: 'Infinity pool pump service', description: 'Quarterly pump and filter service.', category: 'POOL_SPA', priority: 'LOW', status: 'ASSIGNED', assignedToId: maint.id, reportedById: admin.id, estimatedCost: 12000, images: [] } });

  // Sales pipeline: fresh website inquiries.
  const inquiries = [
    ['Grace Villareal', 'grace.villareal@example.com', '+63 917 555 0200', 14, 4, 2, 1, suite.id, 'Celebrating our 10th anniversary — any chance of a sunset-facing suite?'],
    ['Tom Becker', 'tom.becker@example.com', '+49 151 5555 0211', 30, 7, 4, 2, ocean.id, 'Family of four plus grandparents, two connecting rooms if possible.'],
    ['Nina Aquino', 'nina.aquino@example.com', '', 21, 3, 2, 1, villa.id, 'Interested in the villa for a small wedding party.'],
  ] as const;
  let qi = 1;
  for (const [name, email, phone, offset, nights, adults, rooms, roomTypeId, note] of inquiries) {
    const g = await prisma.guest.create({ data: { firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), email, phone: phone || null, country: 'Philippines' } });
    await prisma.inquiry.create({
      data: {
        reference: ref('INQ', qi++), propertyId: property.id, guestId: g.id, guestName: name, guestEmail: email, guestPhone: phone || null,
        checkInDate: addDays(today, offset), checkOutDate: addDays(today, offset + nights), adults, children: 0, rooms,
        preferredRoomTypeId: roomTypeId, specialRequests: note, status: 'NEW', source: 'WEBSITE', expiresAt: addDays(today, 7),
        createdAt: new Date(Date.now() - qi * 3 * 3600_000),
      },
    });
  }

  // Published guest reviews.
  const reviewers = guests.slice(0, 5);
  const reviews: Array<[number, string, string]> = [
    [5, 'The villa was a dream', 'Waking up to the sea from our plunge pool was unreal. Our butler Jomar arranged a private dinner on the beach for our anniversary.'],
    [5, 'Best service on the island', 'Every staff member knew our names by day two. The calamansi mojitos at sunset are a must.'],
    [4, 'Beautiful rooms, perfect location', 'Ocean Deluxe room was spotless and the balcony view of White Beach never got old. Breakfast could start a little earlier.'],
    [5, 'Hilot massage was the highlight', 'The spa is worth the trip alone. Booked again for next year already.'],
    [5, 'Family-friendly luxury', 'The Junior Suite gave our kids space to play and the team set up a sandcastle kit for them. Thank you!'],
  ];
  for (let i = 0; i < reviews.length; i++) {
    const [rating, title, content] = reviews[i];
    await prisma.review.create({ data: { propertyId: property.id, guestId: reviewers[i].id, rating, title, content, isApproved: true, isPublished: true, createdAt: addDays(today, -(i * 9 + 3)) } });
  }

  console.log(`Seeded ${n - 1} reservations, ${guests.length} guests and supporting operations data.`);
  console.log('Done. Staff login: admin@grandresort.com / password123');
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
