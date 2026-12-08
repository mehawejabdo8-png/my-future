
/* =========================================================
   MY FUTURE — Personal Money Manager
   Version 1.0
   Local-first budgeting app. No bank connections or API keys.
========================================================= */

"use strict";

const STORAGE_KEY = "myFutureDataV1";

const DEFAULT_DATA = {
  profile: { name: "" },
  preferences: {
    currency: "USD",
    exchangeRate: 89500,
    theme: "midnight",
    mode: "dark",
    background: "",
    accent: ""
  },
  allocation: {
    savings: 70,
    spending: 20,
    emergency: 10
  },
  openingBalances: {},
  openingSavings: {},
  transactions: [],
  goals: [],
  job: {
    pay: 0,
    frequency: "weekly",
    hours: 0,
    days: 5
  }
};

let data = loadData();
let editingId = null;

/* -------------------- STORAGE -------------------- */

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return structuredClone(DEFAULT_DATA);

    const parsed = JSON.parse(saved);

    return {
      ...structuredClone(DEFAULT_DATA),
      ...parsed,
      profile: { ...DEFAULT_DATA.profile, ...parsed.profile },
      preferences: {
        ...DEFAULT_DATA.preferences,
        ...parsed.preferences
      },
      allocation: {
        ...DEFAULT_DATA.allocation,
        ...parsed.allocation
      },
      openingBalances: parsed.openingBalances || {},
      openingSavings: parsed.openingSavings || {},
      transactions: Array.isArray(parsed.transactions)
        ? parsed.transactions
        : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      job: { ...DEFAULT_DATA.job, ...parsed.job }
    };
  } catch (error) {
    console.error("Could not load saved data:", error);
    return structuredClone(DEFAULT_DATA);
  }
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    showToast("Unable to save. Check your device storage.");
    console.error(error);
  }
}

/* -------------------- HELPERS -------------------- */

const $ = (id) => document.getElementById(id);

function valueOf(form, names, fallback = "") {
  if (!form) return fallback;

  for (const name of names) {
    const element =
      form.elements.namedItem(name) ||
      form.querySelector(`#${CSS.escape(name)}`);

    if (element && element.value !== undefined) {
      return element.value;
    }
  }

  return fallback;
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function money(amount, currency = data.preferences.currency) {
  const number = Number(amount) || 0;

  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "LBP" ? 0 : 2
    }).format(number);
  } catch {
    return `${number.toFixed(2)} ${currency}`;
  }
}

function numberValue(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function makeId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2, 8);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function showToast(message) {
  const toast = $("toast");

  if (toast) {
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(showToast.timeout);
    showToast.timeout = setTimeout(() => {
      toast.classList.remove("show");
    }, 2800);
  } else {
    console.info(message);
  }
}

function currentRate() {
  return Math.max(
    1,
    numberValue(data.preferences.exchangeRate) || 89500
  );
}

function convertAmount(amount, from, to, rate = currentRate()) {
  if (from === to) return numberValue(amount);

  if (from === "USD" && to === "LBP") {
    return numberValue(amount) * rate;
  }

  if (from === "LBP" && to === "USD") {
    return numberValue(amount) / rate;
  }

  return numberValue(amount);
}

function displayAmount(amount, currency) {
  return money(amount, currency);
}

/* -------------------- BALANCE CALCULATIONS -------------------- */

/*
  Income allocations are stored on each income record.
  Changing settings later will NOT change old transactions.
*/

function getBalances() {
  const balances = {};

  function account(currency) {
    if (!balances[currency]) {
      balances[currency] = {
        savings: 0,
        spending: 0,
        emergency: 0,
        income: 0,
        expenses: 0
      };
    }
    return balances[currency];
  }

  for (const [currency, amount] of Object.entries(data.openingBalances)) {
    const saved = numberValue(data.openingSavings[currency]);
    const total = numberValue(amount);

    account(currency).savings += Math.min(saved, total);
    account(currency).spending += Math.max(0, total - saved);
  }

  for (const transaction of data.transactions) {
    const currency = transaction.currency || "USD";
    const amount = numberValue(transaction.amount);
    const balance = account(currency);

    if (transaction.type === "income") {
      const allocation = transaction.allocation || {
        savings: amount * 0.7,
        spending: amount * 0.2,
        emergency: amount * 0.1
      };

      balance.savings += numberValue(allocation.savings);
      balance.spending += numberValue(allocation.spending);
      balance.emergency += numberValue(allocation.emergency);
      balance.income += amount;
    }

    if (transaction.type === "expense") {
      balance.spending -= amount;
      balance.expenses += amount;
    }

    if (transaction.type === "withdrawal") {
      balance.savings -= amount;
      balance.spending += amount;
    }
  }

  return balances;
}

function totalInPreferredCurrency(key) {
  const balances = getBalances();
  const preferred = data.preferences.currency;

  return Object.entries(balances).reduce((total, [currency, account]) => {
    return total + convertAmount(
      account[key],
      currency,
      preferred
    );
  }, 0);
}

function getTotalIncome() {
  return data.transactions
    .filter((t) => t.type === "income")
    .reduce((sum, t) => {
      return sum + convertAmount(
        t.amount,
        t.currency,
        data.preferences.currency,
        t.exchangeRate || currentRate()
      );
    }, 0);
}

function getTotalExpenses() {
  return data.transactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => {
      return sum + convertAmount(
        t.amount,
        t.currency,
        data.preferences.currency,
        t.exchangeRate || currentRate()
      );
    }, 0);
}

/* -------------------- DASHBOARD -------------------- */

function renderDashboard() {
  const currency = data.preferences.currency;

  setText("totalSavings", money(totalInPreferredCurrency("savings"), currency));
  setText(
    "availableSpending",
    money(totalInPreferredCurrency("spending"), currency)
  );
  setText(
    "totalIncome",
    money(getTotalIncome(), currency)
  );
  setText(
    "totalExpenses",
    money(getTotalExpenses(), currency)
  );
  setText(
    "emergencyBalance",
    money(totalInPreferredCurrency("emergency"), currency)
  );
  setText(
    "savingsBalance",
    money(totalInPreferredCurrency("savings"), currency)
  );

  const monthlyIncome = getTransactionsForMonth("income");
  const monthlyExpenses = getTransactionsForMonth("expense");

  setText(
    "monthlySavings",
    money(monthlyIncome - monthlyExpenses, currency)
  );

  renderAllocation();
  renderRecentTransactions();
  renderTransactions();
  renderSavingsChart();
  renderGoals();
  renderJob();
}

function getTransactionsForMonth(type) {
  const month = today().slice(0, 7);

  return data.transactions
    .filter((t) => t.type === type && String(t.date).startsWith(month))
    .reduce((sum, t) => {
      return sum + convertAmount(
        t.amount,
        t.currency,
        data.preferences.currency,
        t.exchangeRate || currentRate()
      );
    }, 0);
}

function renderAllocation() {
  const allocation = data.allocation;

  setText("savingsPercentValue", `${allocation.savings}%`);
  setText("spendingPercentValue", `${allocation.spending}%`);
  setText("emergencyPercentValue", `${allocation.emergency}%`);

  const savingsBar = $("savingsBar");
  const spendingBar = $("spendingBar");
  const emergencyBar = $("emergencyBar");

  if (savingsBar) savingsBar.style.width = `${allocation.savings}%`;
  if (spendingBar) spendingBar.style.width = `${allocation.spending}%`;
  if (emergencyBar) emergencyBar.style.width = `${allocation.emergency}%`;

  setText(
    "allocationTotal",
    `${allocation.savings + allocation.spending + allocation.emergency}%`
  );
}

function transactionDescription(transaction) {
  return transaction.notes ||
    transaction.category ||
    transaction.source ||
    transaction.type;
}

function renderTransactionItem(transaction) {
  const isIncome = transaction.type === "income";
  const isWithdrawal = transaction.type === "withdrawal";
  const sign = isIncome ? "+" : isWithdrawal ? "↗" : "−";
  const className = isIncome ? "income" : "expense";

  return `
    <div class="transaction-row">
      <div class="transaction-info">
        <strong>${escapeHTML(transactionDescription(transaction))}</strong>
        <small>${escapeHTML(transaction.date || "")} ·
          ${escapeHTML(transaction.type)}</small>
      </div>
      <div class="transaction-amount ${className}">
        ${sign}${escapeHTML(money(transaction.amount, transaction.currency))}
      </div>
      <div class="transaction-actions">
        <button type="button" data-edit="${escapeHTML(transaction.id)}"
          aria-label="Edit transaction">Edit</button>
        <button type="button" data-delete="${escapeHTML(transaction.id)}"
          aria-label="Delete transaction">Delete</button>
      </div>
    </div>
  `;
}

function renderRecentTransactions() {
  const container = $("recentTransactions");
  if (!container) return;

  const recent = [...data.transactions]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 5);

  container.innerHTML = recent.length
    ? recent.map(renderTransactionItem).join("")
    : '<p class="empty-state">No transactions yet. Add your first income or expense.</p>';
}

function renderTransactions() {
  const container = $("transactionsList");
  if (!container) return;

  const search = ($("transactionSearch")?.value || "").toLowerCase();
  const filter = $("transactionFilter")?.value || "all";

  const results = [...data.transactions]
    .filter((t) => {
      const matchesType = filter === "all" || t.type === filter;
      const text = [
        t.category, t.source, t.notes, t.date
      ].join(" ").toLowerCase();

      return matchesType && text.includes(search);
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  container.innerHTML = results.length
    ? results.map(renderTransactionItem).join("")
    : '<p class="empty-state">No matching transactions.</p>';
}

/* -------------------- TRANSACTION MODAL -------------------- */

function openTransactionModal(type = "income") {
  const modal = $("transactionModal");
  const form = $("transactionForm");

  if (form) {
    form.reset();

    const typeInput = form.querySelector(
      '[name="type"], #transactionType'
    );
    if (typeInput) typeInput.value = type;

    const dateInput = form.querySelector(
      '[name="date"], #transactionDate'
    );
    if (dateInput) dateInput.value = today();

    const currencyInput = form.querySelector(
      '[name="currency"], #transactionCurrency'
    );
    if (currencyInput) currencyInput.value = data.preferences.currency;
  }

  if (modal) {
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
  }
}

function closeTransactionModal() {
  const modal = $("transactionModal");
  if (modal) {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }
}

function createTransaction(form) {
  const type = valueOf(form, ["type", "transactionType"], "income");
  const amount = numberValue(
    valueOf(form, ["amount", "transactionAmount"])
  );

  const currency = valueOf(
    form,
    ["currency", "transactionCurrency"],
    data.preferences.currency
  );

  if (amount <= 0) {
    showToast("Enter an amount greater than zero.");
    return;
  }

  const transaction = {
    id: makeId(),
    type,
    amount,
    currency,
    category: valueOf(form, ["category", "transactionCategory"]),
    source: valueOf(form, ["source", "transactionSource"]),
    date: valueOf(form, ["date", "transactionDate"], today()),
    notes: valueOf(form, ["notes", "transactionNotes"]),
    exchangeRate: currentRate(),
    createdAt: new Date().toISOString()
  };

  if (type === "income") {
    const percentages = { ...data.allocation };

    transaction.allocationPercentages = percentages;
    transaction.allocation = {
      savings: amount * percentages.savings / 100,
      spending: amount * percentages.spending / 100,
      emergency: amount * percentages.emergency / 100
    };
  }

  if (type === "expense") {
    const available = getBalances()[currency]?.spending || 0;

    if (amount > available) {
      const accepted = window.confirm(
        "This expense is greater than your available spending balance. Record it anyway?"
      );
      if (!accepted) return;
    }
  }

  if (type === "withdrawal") {
    const available = getBalances()[currency]?.savings || 0;

    if (amount > available) {
      showToast("You don't have enough savings in this currency.");
      return;
    }
  }

  data.transactions.push(transaction);
  saveData();
  closeTransactionModal();
  renderAll();
  showToast("Transaction added successfully.");
}

/* -------------------- EDIT AND DELETE -------------------- */

function editTransaction(id) {
  const transaction = data.transactions.find((t) => t.id === id);
  if (!transaction) return;

  editingId = id;

  const form = $("editTransactionForm");
  const modal = $("editTransactionModal");

  if (!form || !modal) {
    showToast("The edit form is not available in this version.");
    return;
  }

  const fields = {
    amount: transaction.amount,
    currency: transaction.currency,
    category: transaction.category,
    source: transaction.source,
    date: transaction.date,
    notes: transaction.notes
  };

  for (const [name, value] of Object.entries(fields)) {
    const input = form.elements.namedItem(name) ||
      form.querySelector(`#edit${name[0].toUpperCase()}${name.slice(1)}`);

    if (input) input.value = value ?? "";
  }

  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
}

function saveEditedTransaction(form) {
  const transaction = data.transactions.find((t) => t.id === editingId);
  if (!transaction) return;

  const amount = numberValue(valueOf(form, ["amount", "editAmount"]));
  if (amount <= 0) {
    showToast("Enter a valid amount.");
    return;
  }

  const currency = valueOf(
    form,
    ["currency", "editCurrency"],
    transaction.currency
  );

  transaction.amount = amount;
  transaction.currency = currency;
  transaction.category = valueOf(
    form, ["category", "editCategory"], transaction.category
  );
  transaction.source = valueOf(
    form, ["source", "editSource"], transaction.source
  );
  transaction.date = valueOf(
    form, ["date", "editDate"], transaction.date
  );
  transaction.notes = valueOf(
    form, ["notes", "editNotes"], transaction.notes
  );

  if (transaction.type === "income") {
    const percentages = transaction.allocationPercentages ||
      data.allocation;

    transaction.allocationPercentages = percentages;
    transaction.allocation = {
      savings: amount * percentages.savings / 100,
      spending: amount * percentages.spending / 100,
      emergency: amount * percentages.emergency / 100
    };
  }

  transaction.exchangeRate = currentRate();

  saveData();
  closeEditModal();
  renderAll();
  showToast("Transaction updated.");
}

function deleteTransaction(id) {
  const accepted = window.confirm(
    "Delete this transaction? Your balances will be recalculated."
  );

  if (!accepted) return;

  data.transactions = data.transactions.filter((t) => t.id !== id);
  saveData();
  renderAll();
  showToast("Transaction deleted.");
}

function closeEditModal() {
  const modal = $("editTransactionModal");
  if (modal) {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }
  editingId = null;
}

/* -------------------- SAVINGS GOALS -------------------- */

function renderGoals() {
  const container = $("goalsList");
  if (!container) return;

  if (!data.goals.length) {
    container.innerHTML =
      '<p class="empty-state">Create your first savings goal.</p>';
    return;
  }

  container.innerHTML = data.goals.map((goal) => {
    const balance = getBalances()[goal.currency]?.savings || 0;
    const progress = goal.target > 0
      ? Math.min(100, Math.max(0, balance / goal.target * 100))
      : 0;

    return `
      <article class="goal-card">
        <div class="goal-heading">
          <strong>${escapeHTML(goal.name)}</strong>
          <button type="button" data-delete-goal="${escapeHTML(goal.id)}">
            Delete
          </button>
        </div>
        <p>${escapeHTML(money(balance, goal.currency))} saved of
          ${escapeHTML(money(goal.target, goal.currency))}</p>
        <div class="progress-track">
          <div class="progress-fill" style="width:${progress}%"></div>
        </div>
        <small>${progress.toFixed(0)}% complete ·
          ${escapeHTML(goal.currency)}</small>
      </article>
    `;
  }).join("");
}

function createGoal(form) {
  const name = valueOf(form, ["name", "goalName"]).trim();
  const target = numberValue(valueOf(form, ["target", "goalTarget"]));
  const currency = valueOf(
    form, ["currency", "goalCurrency"], data.preferences.currency
  );

  if (!name || target <= 0) {
    showToast("Enter a goal name and a target greater than zero.");
    return;
  }

  data.goals.push({
    id: makeId(),
    name,
    target,
    currency,
    createdAt: today()
  });

  saveData();
  form.reset();
  renderGoals();
  showToast("Savings goal created.");
}

function deleteGoal(id) {
  if (!window.confirm("Delete this savings goal?")) return;

  data.goals = data.goals.filter((goal) => goal.id !== id);
  saveData();
  renderGoals();
}

/* -------------------- SUMMER JOB MODE -------------------- */

function renderJob() {
  const job = data.job;
  const pay = numberValue(job.pay);
  let monthlyEstimate = 0;

  if (job.frequency === "daily") {
    monthlyEstimate = pay * numberValue(job.days) * 4.33;
  } else if (job.frequency === "weekly") {
    monthlyEstimate = pay * 4.33;
  } else {
    monthlyEstimate = pay;
  }

  setText(
    "estimatedMonthlyEarnings",
    money(monthlyEstimate, data.preferences.currency)
  );

  const actual = data.transactions
    .filter((t) =>
      t.type === "income" &&
      (t.category === "salary" || t.source === "salary")
    )
    .reduce((sum, t) => sum + convertAmount(
      t.amount,
      t.currency,
      data.preferences.currency,
      t.exchangeRate || currentRate()
    ), 0);

  setText(
    "actualSalaryReceived",
    money(actual, data.preferences.currency)
  );

  setText("jobPayDisplay", money(pay, data.preferences.currency));
  setText("jobHoursDisplay", `${numberValue(job.hours)} hours`);
  setText("jobDaysDisplay", `${numberValue(job.days)} days`);
}

/* -------------------- APPEARANCE -------------------- */

function applyTheme() {
  const preferences = data.preferences;
  const body = document.body;

  if (body) {
    body.dataset.theme = preferences.theme || "midnight";
    body.dataset.mode = preferences.mode || "dark";
  }

  document.documentElement.style.removeProperty("--bg");
  document