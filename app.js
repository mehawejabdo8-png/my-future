 
/* =========================================================
   MY FUTURE — Personal Money Manager
   Complete app.js — Version 2.0
   Local-first budgeting. No bank connections or API keys.
========================================================= */

"use strict";

/* ==================== CONFIGURATION ==================== */

const STORAGE_KEY = "myFutureDataV1";

const DEFAULT_DATA = {
  profile: { name: "" },
  preferences: {
    currency: "USD",
    exchangeRate: 89500,
    theme: "midnight",
    mode: "dark"
  },
  allocation: {
    savings: 70,
    spending: 20,
    emergency: 10
  },
  openingBalances: {
    USD: 0,
    LBP: 0
  },
  openingSavings: {
    USD: 0,
    LBP: 0
  },
  transactions: [],
  goals: [],
  job: {
    name: "",
    pay: 0,
    frequency: "weekly",
    currency: "USD",
    hours: 0,
    days: 5
  }
};

let data = loadData();
let editingId = null;

/* ==================== STORAGE ==================== */

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (!saved) return clone(DEFAULT_DATA);

    const parsed = JSON.parse(saved);

    return {
      ...clone(DEFAULT_DATA),
      ...parsed,
      profile: {
        ...DEFAULT_DATA.profile,
        ...(parsed.profile || {})
      },
      preferences: {
        ...DEFAULT_DATA.preferences,
        ...(parsed.preferences || {})
      },
      allocation: {
        ...DEFAULT_DATA.allocation,
        ...(parsed.allocation || {})
      },
      openingBalances: {
        ...DEFAULT_DATA.openingBalances,
        ...(parsed.openingBalances || {})
      },
      openingSavings: {
        ...DEFAULT_DATA.openingSavings,
        ...(parsed.openingSavings || {})
      },
      transactions: Array.isArray(parsed.transactions)
        ? parsed.transactions
        : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      job: {
        ...DEFAULT_DATA.job,
        ...(parsed.job || {})
      }
    };
  } catch (error) {
    console.error("Could not load MY FUTURE data:", error);
    return clone(DEFAULT_DATA);
  }
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    showToast("Could not save. Check your device storage.");
    console.error(error);
  }
}

/* ==================== HELPERS ==================== */

const $ = (id) => document.getElementById(id);

function numberValue(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function makeId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2, 8);
}

function today() {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

function money(amount, currency = data.preferences.currency) {
  const value = numberValue(amount);

  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "LBP" ? 0 : 2
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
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

  if (!toast) {
    console.info(message);
    return;
  }

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(showToast.timeout);

  showToast.timeout = setTimeout(() => {
    toast.classList.remove("show");
  }, 2800);
}

function getField(form, names, fallback = "") {
  if (!form) return fallback;

  for (const name of names) {
    const field =
      form.elements.namedItem(name) ||
      form.querySelector(`#${name}`);

    if (field && field.value !== undefined) {
      return field.value;
    }
  }

  return fallback;
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function setValue(id, value) {
  const element = $(id);
  if (element) element.value = value;
}

function currentRate() {
  return Math.max(
    1,
    numberValue(data.preferences.exchangeRate) || 89500
  );
}

function convertAmount(amount, from, to, rate = currentRate()) {
  const value = numberValue(amount);

  if (from === to) return value;

  if (from === "USD" && to === "LBP") {
    return value * rate;
  }

  if (from === "LBP" && to === "USD") {
    return value / rate;
  }

  return value;
}

function preferredAmount(amount, currency, rate) {
  return convertAmount(
    amount,
    currency || "USD",
    data.preferences.currency,
    rate || currentRate()
  );
}

/* ==================== BALANCE CALCULATIONS ==================== */

/*
  Each income transaction saves its own allocation.
  Changing the allocation settings affects new income only.
*/

function getBalances() {
  const balances = {
    USD: {
      savings: 0,
      spending: 0,
      emergency: 0,
      income: 0,
      expenses: 0
    },
    LBP: {
      savings: 0,
      spending: 0,
      emergency: 0,
      income: 0,
      expenses: 0
    }
  };

  for (const currency of ["USD", "LBP"]) {
    const total = numberValue(data.openingBalances[currency]);
    const saved = Math.min(
      total,
      Math.max(0, numberValue(data.openingSavings[currency]))
    );

    balances[currency].savings += saved;
    balances[currency].spending += Math.max(0, total - saved);
  }

  for (const transaction of data.transactions) {
    const currency = transaction.currency || "USD";

    if (!balances[currency]) continue;

    const account = balances[currency];
    const amount = numberValue(transaction.amount);

    if (transaction.type === "income") {
      const allocation = transaction.allocation || {
        savings: amount * 0.7,
        spending: amount * 0.2,
        emergency: amount * 0.1
      };

      account.savings += numberValue(allocation.savings);
      account.spending += numberValue(allocation.spending);
      account.emergency += numberValue(allocation.emergency);
      account.income += amount;
    }

    if (transaction.type === "expense") {
      account.spending -= amount;
      account.expenses += amount;
    }

    if (transaction.type === "withdrawal") {
      account.savings -= amount;
      account.spending += amount;
    }
  }

  return balances;
}

function totalBalance(key) {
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

function transactionTotal(type, monthOnly = false) {
  const month = today().slice(0, 7);

  return data.transactions
    .filter((transaction) => {
      if (transaction.type !== type) return false;

      if (
        monthOnly &&
        !String(transaction.date || "").startsWith(month)
      ) {
        return false;
      }

      return true;
    })
    .reduce((sum, transaction) => {
      return sum + preferredAmount(
        transaction.amount,
        transaction.currency,
        transaction.exchangeRate
      );
    }, 0);
}

/* ==================== NAVIGATION ==================== */

function showPage(pageName) {
  const pages = document.querySelectorAll(".page");
  const navItems = document.querySelectorAll(".nav-item");

  pages.forEach((page) => {
    page.classList.toggle(
      "active",
      page.id === `page-${pageName}`
    );
  });

  navItems.forEach((item) => {
    item.classList.toggle(
      "active",
      item.dataset.page === pageName
    );
  });

document.querySelectorAll(".nav-item").forEach(item => {
  item.classList.toggle("active", item.dataset.page === pageName);
});

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setupNavigation() {
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => {
      showPage(button.dataset.page);
    });
  });

  document.querySelectorAll("[data-go]").forEach((button) => {
    button.addEventListener("click", () => {
      showPage(button.dataset.go);
    });
  });
}

/* ==================== DASHBOARD ==================== */

function renderDashboard() {
  const currency = data.preferences.currency;
  const balances = getBalances();

  const total = totalBalance("savings") +
    totalBalance("spending") +
    totalBalance("emergency");

  setText("totalMoney", money(total, currency));
  setText("totalSavings", money(totalBalance("savings"), currency));
  setText("availableSpending", money(totalBalance("spending"), currency));
  setText("emergencyBalance", money(totalBalance("emergency"), currency));

  setText("monthIncome", money(transactionTotal("income", true), currency));
  setText("monthExpenses", money(transactionTotal("expense", true), currency));

  setText(
    "monthlySavings",
    money(
      transactionTotal("income", true) -
      transactionTotal("expense", true),
      currency
    )
  );

  setText("todayLabel", new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric"
  }));

  const name = data.profile.name.trim();

  setText(
    "welcomeTitle",
    name ? `Welcome back, ${name}!` : "Welcome to MY FUTURE"
  );

  setText("currencyDisplay", currency);

  renderAllocation();
  renderRecentTransactions();
  renderTransactions();
  renderMonthlyChart();
  renderSavingsPage();
  renderGoals();
  renderJob();
}

function renderAllocation() {
  const allocation = data.allocation;

  setText("allocationTotal",
    `${allocation.savings + allocation.spending + allocation.emergency}%`
  );

  setText("savingsPercentLabel", `${allocation.savings}%`);
  setText("spendingPercentLabel", `${allocation.spending}%`);
  setText("emergencyPercentLabel", `${allocation.emergency}%`);

  const bars = [
    ["savingsAllocationBar", allocation.savings],
    ["spendingAllocationBar", allocation.spending],
    ["emergencyAllocationBar", allocation.emergency]
  ];

  bars.forEach(([id, value]) => {
    const element = $(id);
    if (element) element.style.width = `${value}%`;
  });
}

function renderMonthlyChart() {
  const container = $("monthlyChart");
  if (!container) return;

  const months = [];

  for (let i = 5; i >= 0; i--) {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - i);

    const key = date.toISOString().slice(0, 7);

    const income = data.transactions
      .filter((t) => t.type === "income" &&
        String(t.date).startsWith(key))
      .reduce((sum, t) => sum + preferredAmount(
        t.amount, t.currency, t.exchangeRate
      ), 0);

    const expenses = data.transactions
      .filter((t) => t.type === "expense" &&
        String(t.date).startsWith(key))
      .reduce((sum, t) => sum + preferredAmount(
        t.amount, t.currency, t.exchangeRate
      ), 0);

    months.push({
      label: date.toLocaleDateString("en-US", { month: "short" }),
      income,
      expenses
    });
  }

  const maximum = Math.max(
    1,
    ...months.flatMap((m) => [m.income, m.expenses])
  );

  container.innerHTML = `
    <div class="chart-bars">
      ${months.map((month) => `
        <div class="chart-column">
          <div class="chart-bar-pair">
            <div class="chart-bar income-bar"
              style="height:${month.income / maximum * 100}%"
              title="Income: ${escapeHTML(money(month.income))}">
            </div>
            <div class="chart-bar expense-bar"
              style="height:${month.expenses / maximum * 100}%"
              title="Expenses: ${escapeHTML(money(month.expenses))}">
            </div>
          </div>
          <small>${escapeHTML(month.label)}</small>
        </div>
      `).join("")}
    </div>
    <div class="chart-legend">
      <span>Income</span>
      <span>Expenses</span>
    </div>
  `;
}

/* ==================== TRANSACTIONS ==================== */

function transactionTitle(transaction) {
  return transaction.note ||
    transaction.category ||
    transaction.source ||
    transaction.type;
}

function transactionHTML(transaction) {
  const income = transaction.type === "income";
  const withdrawal = transaction.type === "withdrawal";
  const sign = income ? "+" : withdrawal ? "↗" : "−";
  const colorClass = income ? "income" : "expense";

  return `
    <div class="transaction-row">
      <div class="transaction-info">
        <strong>${escapeHTML(transactionTitle(transaction))}</strong>
        <small>
          ${escapeHTML(transaction.date || "")}
          · ${escapeHTML(transaction.type)}
          · ${escapeHTML(transaction.currency || "USD")}
        </small>
      </div>

      <div class="transaction-amount ${colorClass}">
        ${sign}${escapeHTML(money(
          transaction.amount,
          transaction.currency || "USD"
        ))}
      </div>

      <div class="transaction-actions">
        <button type="button" data-edit="${escapeHTML(transaction.id)}">
          Edit
        </button>
        <button type="button" data-delete="${escapeHTML(transaction.id)}">
          Delete
        </button>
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
    ? recent.map(transactionHTML).join("")
    : `<p class="empty-state">
        No transactions yet. Add your first income or expense.
      </p>`;
}

function renderTransactions() {
  const container = $("allTransactions");
  if (!container) return;

  const search = ($("transactionSearch")?.value || "").toLowerCase();
  const filter = $("transactionFilter")?.value || "all";

  const results = [...data.transactions]
    .filter((transaction) => {
      const matchesType =
        filter === "all" || transaction.type === filter;

      const searchable = [
        transaction.category,
        transaction.source,
        transaction.note,
        transaction.date,
        transaction.type
      ].join(" ").toLowerCase();

      return matchesType && searchable.includes(search);
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  container.innerHTML = results.length
    ? results.map(transactionHTML).join("")
    : `<p class="empty-state">No matching transactions.</p>`;
}

function openTransactionDialog(type = "income", transaction = null) {
  const dialog = $("transactionDialog");
  const form = $("transactionForm");

  if (!dialog || !form) {
    showToast("Transaction form could not be found.");
    return;
  }

  form.reset();

  editingId = transaction ? transaction.id : null;

  setText(
    "transactionDialogTitle",
    transaction ? "Edit Transaction" : "Add Transaction"
  );

  setValue("editTransactionId", transaction?.id || "");
  setValue("entryType", transaction?.type || type);
  setValue("entryAmount", transaction?.amount ?? "");
  setValue("entryCurrency",
    transaction?.currency || data.preferences.currency
  );
  setValue("entryCategory", transaction?.category || "");
  setValue("entryDate", transaction?.date || today());
  setValue("entryNote", transaction?.note || "");

  const source = form.querySelector(
    '[name="source"], #entrySource'
  );

  if (source) source.value = transaction?.source || "";

  setText(
    "sourceLabel",
    type === "income" ? "Income source" : "Details"
  );

  const notice = $("allocationNotice");
  if (notice) {
    notice.hidden = (transaction?.type || type) !== "income";
  }

  dialog.classList.add("open");
  dialog.setAttribute("aria-hidden", "false");
}

function closeTransactionDialog() {
  const dialog = $("transactionDialog");

  if (dialog) {
    dialog.classList.remove("open");
    dialog.setAttribute("aria-hidden", "true");
  }

  editingId = null;
}

function saveTransaction(form) {
  const type = getField(form, ["entryType"], "income");
  const amount = numberValue(getField(form, ["entryAmount"]));
  const currency = getField(
    form,
    ["entryCurrency"],
    data.preferences.currency
  );

  if (amount <= 0) {
    showToast("Enter an amount greater than zero.");
    return;
  }

  if (!["USD", "LBP"].includes(currency)) {
    showToast("Choose USD or LBP.");
    return;
  }

  const existingId = getField(form, ["editTransactionId"]);
  const existing = data.transactions.find(
    (t) => t.id === (existingId || editingId)
  );

  const source = getField(form, ["entrySource", "source"]);
  const category = getField(form, ["entryCategory"]);
  const note = getField(form, ["entryNote"]);
  const date = getField(form, ["entryDate"], today());

  const transaction = existing || {
    id: makeId(),
    createdAt: new Date().toISOString()
  };

  transaction.type = type;
  transaction.amount = amount;
  transaction.currency = currency;
  transaction.category = category;
  transaction.source = source;
  transaction.note = note;
  transaction.date = date;

  if (!existing) {
    transaction.exchangeRate = currentRate();
  }

  if (type === "income") {
    /*
      Existing income keeps its original allocation percentages.
      New income uses the current settings.
    */
    const percentages = existing?.allocationPercentages ||
      { ...data.allocation };

    transaction.allocationPercentages = { ...percentages };

    transaction.allocation = {
      savings: amount * percentages.savings / 100,
      spending: amount * percentages.spending / 100,
      emergency: amount * percentages.emergency / 100
    };
  }

  if (type === "expense") {
    const available = getBalances()[currency].spending;

    if (!existing && amount > available) {
      if (!window.confirm(
        "This expense is greater than your available spending balance. Record it anyway?"
      )) return;
    }
  }

  if (type === "withdrawal") {
    const available = getBalances()[currency].savings;

    if (!existing && amount > available) {
      showToast("Not enough savings in this currency.");
      return;
    }
  }

  if (existing) {
    const index = data.transactions.findIndex(
      (t) => t.id === existing.id
    );
    data.transactions[index] = transaction;
  } else {
    data.transactions.push(transaction);
  }

  saveData();
  closeTransactionDialog();
  renderAll();
  showToast(existing ? "Transaction updated." : "Transaction added.");
}

function deleteTransaction(id) {
  if (!window.confirm(
    "Delete this transaction? Your balances will be recalculated."
  )) return;

  data.transactions = data.transactions.filter(
    (transaction) => transaction.id !== id
  );

  saveData();
  renderAll();
  showToast("Transaction deleted.");
}

/* ==================== SAVINGS PAGE ==================== */

function renderSavingsPage() {
  const balances = getBalances();
  const preferred = data.preferences.currency;

  setText("savingsPageBalance", money(totalBalance("savings"), preferred));

  for (const currency of ["USD", "LBP"]) {
    setText(
      currency === "USD" ? "usdSavings" : "lbpSavings",
      money(balances[currency].savings, currency)
    );

    setText(
      currency === "USD" ? "usdSpending" : "lbpSpending",
      money(balances[currency].spending, currency)
    );

    setText(
      currency === "USD" ? "usdEmergency" : "lbpEmergency",
      money(balances[currency].emergency, currency)
    );
  }

  setText(
    "savingsEmergencyBalance",
    money(totalBalance("emergency"), preferred)
  );

  const history = $("savingsHistory");

  if (history) {
    const items = data.transactions
      .filter((t) => t.type === "income" || t.type === "withdrawal")
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 12);

    history.innerHTML = items.length
      ? items.map(transactionHTML).join("")
      : `<p class="empty-state">Your savings activity will appear here.</p>`;
  }
}


==================== GOALS ==================== */

function renderGoals() {
  const container = $("goalsList");
  if (!container) return;

  if (!data.goals.length) {
    container.innerHTML =
      `<p class="empty-state">Create your first savings goal.</p>`;
    return;
  }

  container.innerHTML = data.goals.map((goal) => {
    const saved = numberValue(goal.saved);
    const target = numberValue(goal.target);
    const progress = target > 0
      ? Math.min(100, Math.max(0, saved / target * 100))
      : 0;

    return `
      <article class="goal-card">
        <div class="goal-heading">
          <strong>${escapeHTML(goal.name)}</strong>
          <button type="button" data-delete-goal="${escapeHTML(goal.id)}">
            Delete
          </button>
        </div>
        <p>${escapeHTML(money(saved, goal.currency))} saved of
          ${escapeHTML(money(target, goal.currency))}</p>
        <div class="progress-track">
          <div class="progress-fill" style="width:${progress}%"></div>
        </div>
        <small>${progress.toFixed(0)}% complete</small>
        <button type="button" data-contribute-goal="${escapeHTML(goal.id)}">
          Add progress
        </button>
      </article>
    `;
  }).join("");
}

function createGoal(form) {
  const name = getField(form, ["goalName"]).trim();
  const target = numberValue(getField(form, ["goalTarget"]));
  const currency = getField(form, ["goalCurrency"], data.preferences.currency);
  const saved = numberValue(getField(form, ["goalSaved"]));

  if (!name || target <= 0 || saved < 0 || saved > target) {
    showToast("Enter a valid goal name, target and starting amount.");
    return;
  }

  data.goals.push({
    id: makeId(),
    name,
    target,
    saved,
    currency,
    createdAt: today()
  });

  saveData();
  form.reset();
  closeGoalDialog();
  renderGoals();
  showToast("Your goal has been created.");
}

function deleteGoal(id) {
  if (!window.confirm("Delete this savings goal?")) return;

  data.goals = data.goals.filter((goal) => goal.id !== id);
  saveData();
  renderGoals();
}

function contributeToGoal(id) {
  const goal = data.goals.find((item) => item.id === id);
  if (!goal) return;

  const remaining = Math.max(0, goal.target - goal.saved);

  if (remaining <= 0) {
    showToast("This goal is already complete!");
    return;
  }

  const answer = window.prompt(
    `How much progress should be added to ${goal.name}? (${goal.currency})`
  );

  if (answer === null) return;

  const amount = numberValue(answer);

  if (amount <= 0 || amount > remaining) {
    showToast("Enter a valid amount up to the remaining target.");
    return;
  }

  goal.saved += amount;
  saveData();
  renderGoals();
  showToast("Goal progress updated.");
}

function openGoalDialog() {
  const dialog = $("goalDialog");
  const form = $("goalForm");

  if (form) {
    form.reset();
    setValue("goalCurrency", data.preferences.currency);
  }

  if (dialog) {
    dialog.classList.add("open");
    dialog.setAttribute("aria-hidden", "false");
  }
}

function closeGoalDialog() {
  const dialog = $("goalDialog");

  if (dialog) {
    dialog.classList.remove("open");
    dialog.setAttribute("aria-hidden", "true");
  }
}

/* ==================== SUMMER JOB MODE ==================== */

function renderJob() {
  const job = data.job;
  const pay = numberValue(job.pay);
  let estimate = 0;

  if (job.frequency === "daily") {
    estimate = pay * numberValue(job.days) * 4.33;
  } else if (job.frequency === "weekly") {
    estimate = pay * 4.33;
  } else {
    estimate = pay;
  }

  const currency = job.currency || data.preferences.currency;

  setText("jobEstimated", money(estimate, currency));

  const actual = data.transactions
    .filter((t) =>
      t.type === "income" &&
      (
        t.category === "salary" ||
        (t.source || "").toLowerCase() === "salary" ||
        (t.source || "").toLowerCase() === "job"
      )
    )
    .reduce((sum, t) => sum + preferredAmount(
      t.amount, t.currency, t.exchangeRate
    ), 0);

  setText("jobActual", money(actual, data.preferences.currency));
}

function saveJobSettings(form) {
  data.job = {
    name: getField(form, ["jobName"]),
    pay: numberValue(getField(form, ["jobPay"])),
    frequency: getField(form, ["jobFrequency"], "weekly"),
    currency: getField(form, ["jobCurrency"], "USD"),
    hours: numberValue(getField(form, ["jobHours"])),
    days: numberValue(getField(form, ["jobDays"], 5))
  };

  saveData();
  renderJob();
  showToast("Job settings saved.");
}

function recordSalary() {
  const job = data.job;

  if (numberValue(job.pay) <= 0) {
    showToast("Set your salary in Summer Job Mode first.");
    return;
  }

  const amount = numberValue(job.pay);

  const transaction = {
    id: makeId(),
    type: "income",
    amount,
    currency: job.currency || "USD",
    category: "salary",
    source: "Salary",
    note: job.name ? `${job.name} salary` : "Summer job salary",
    date: today(),
    exchangeRate: currentRate(),
    allocationPercentages: { ...data.allocation },
    allocation: {
      savings: amount * data.allocation.savings / 100,
      spending: amount * data.allocation.spending / 100,
      emergency: amount * data.allocation.emergency / 100
    },
    createdAt: new Date().toISOString()
  };

  data.transactions.push(transaction);
  saveData();
  renderAll();
  showToast("Salary payment recorded.");
}

/* ==================== SETTINGS ==================== */

function renderSettings() {
  setValue("profileName", data.profile.name);
  setValue("preferredCurrency", data.preferences.currency);
  setValue("exchangeRate", data.preferences.exchangeRate);

  setValue("settingsSavings", data.allocation.savings);
  setValue("settingsSpending", data.allocation.spending);
  setValue("settingsEmergency", data.allocation.emergency);

  setText("settingsSavingsValue", `${data.allocation.savings}%`);
  setText("settingsSpendingValue", `${data.allocation.spending}%`);
  setText("settingsEmergencyValue", `${data.allocation.emergency}%`);

  setText(
    "settingsAllocationTotal",
    `${data.allocation.savings + data.allocation.spending + data.allocation.emergency}%`
  );

  setValue("themeSelect", data.preferences.theme);
  setValue("modeSelect", data.preferences.mode);

  setValue("startUsdTotal", data.openingBalances.USD);
  setValue("startUsdSaved", data.openingSavings.USD);
  setValue("startLbpTotal", data.openingBalances.LBP);
  setValue("startLbpSaved", data.openingSavings.LBP);
}

function saveProfile(form) {
  data.profile.name = getField(form, ["profileName"]).trim();
  saveData();
  renderDashboard();
  showToast("Profile updated.");
}

function saveCurrencySettings(form) {
  const currency = getField(form, ["preferredCurrency"], "USD");
  const rate = numberValue(getField(form, ["exchangeRate"]));

  if (!["USD", "LBP"].includes(currency) || rate <= 0) {
    showToast("Choose a currency and enter a valid exchange rate.");
    return;
  }

  data.preferences.currency = currency;
  data.preferences.exchangeRate = rate;

  saveData();
  renderAll();
  showToast("Currency settings saved.");
}

function updateAllocationLabels() {
  const savings = numberValue($("settingsSavings")?.value);
  const spending = numberValue($("settingsSpending")?.value);
  const emergency = numberValue($("settingsEmergency")?.value);

  setText("settingsSavingsValue", `${savings}%`);
  setText("settingsSpendingValue", `${spending}%`);
  setText("settingsEmergencyValue", `${emergency}%`);

  setText(
    "settingsAllocationTotal",
    `${savings + spending + emergency}%`
  );
}

function saveAllocationSettings() {
  const savings = numberValue($("settingsSavings")?.value);
  const spending = numberValue($("settingsSpending")?.value);
  const emergency = numberValue($("settingsEmergency")?.value);

  if (
    savings < 0 || spending < 0 || emergency < 0 ||
    savings + spending + emergency !== 100
  ) {
    showToast("Your percentages must add up to 100%.");
    return;
  }

  data.allocation = { savings, spending, emergency };

  saveData();
  renderAll();
  showToast("Allocation saved for future income.");
}

function saveAppearance() {
  data.preferences.theme = $("themeSelect")?.value || "midnight";
  data.preferences.mode = $("modeSelect")?.value || "dark";

  applyTheme();
  saveData();
  showToast("Appearance updated.");
}

function saveStartingBalances(form) {
  const usdTotal = numberValue(getField(form, ["startUsdTotal"]));
  const usdSaved = numberValue(getField(form, ["startUsdSaved"]));
  const lbpTotal = numberValue(getField(form, ["startLbpTotal"]));
  const lbpSaved = numberValue(getField(form, ["startLbpSaved"]));

  if (
    usdTotal < 0 || usdSaved < 0 ||
    lbpTotal < 0 || lbpSaved < 0 ||
    usdSaved > usdTotal || lbpSaved > lbpTotal
  ) {
    showToast("Check your starting balances.");
    return;
  }

  data.openingBalances = { USD: usdTotal, LBP: lbpTotal };
  data.openingSavings = { USD: usdSaved, LBP: lbpSaved };

  saveData();
  renderAll();
  showToast("Starting balances saved.");
}

function applyTheme() {
  document.body.dataset.theme = data.preferences.theme || "midnight";
  document.body.dataset.mode = data.preferences.mode || "dark";
}

/* ==================== BACKUP AND RESTORE ==================== */

function exportData() {
  const backup = {
    app: "MY FUTURE",
    version: 2,
    exportedAt: new Date().toISOString(),
    data
  };

  const blob = new Blob(
    [JSON.stringify(backup, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `my-future-backup-${today()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
  showToast("Backup exported.");
}

function importData(file) {
  if (!file) return;

  const reader = new FileReader();

  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const imported = parsed.data || parsed;

      if (
        !imported ||
        !Array.isArray(imported.transactions) ||
        !Array.isArray(imported.goals)
      ) {
        throw new Error("Invalid backup file");
      }

      if (!window.confirm(
        "Restore this backup? Your current app data will be replaced."
      )) return;

      data = {
        ...clone(DEFAULT_DATA),
        ...imported,
        profile: { ...DEFAULT_DATA.profile, ...(imported.profile || {}) },
        preferences: { ...DEFAULT_DATA.preferences, ...(imported.preferences || {}) },
        allocation: { ...DEFAULT_DATA.allocation, ...(imported.allocation || {}) },
        openingBalances: { ...DEFAULT_DATA.openingBalances, ...(imported.openingBalances || {}) },
        openingSavings: { ...DEFAULT_DATA.openingSavings, ...(imported.openingSavings || {}) },
        job: { ...DEFAULT_DATA.job, ...(imported.job || {}) }
      };

      saveData();
      applyTheme();
      renderAll();
      showToast("Backup restored successfully.");
    } catch (error) {
      console.error(error);
      showToast("That backup file is not valid.");
    }
  };

  reader.readAsText(file);
}

function resetData() {
  if (!window.confirm(
    "This will permanently delete all MY FUTURE data stored in this browser. Continue?"
  )) return;

  if (!window.confirm("Confirm one more time to reset everything.")) return;

  data = clone(DEFAULT_DATA);
  saveData();
  applyTheme();
  renderAll();
  showToast("MY FUTURE has been reset.");
}

/* ==================== BUDGET ASSISTANT ==================== */

function assistantReply(question) {
  const q = question.toLowerCase();
  const currency = data.preferences.currency;

  const savings = totalBalance("savings");
  const spending = totalBalance("spending");
  const emergency = totalBalance("emergency");
  const income = transactionTotal("income", true);
  const expenses = transactionTotal("expense", true);

  if (q.includes("save") || q.includes("savings") || q.includes("goal")) {
    return `Your current savings balance is ${money(savings, currency)}. Your savings allocation is ${data.allocation.savings}%. Try setting a clear goal and adding to it regularly.`;
  }

  if (q.includes("spend") || q.includes("budget") || q.includes("available")) {
    return `Your available spending balance is ${money(spending, currency)}. Your spending allocation is ${data.allocation.spending}%. Check your recent expenses before making a new purchase.`;
  }

  if (q.includes("emergency")) {
    return `Your emergency fund balance is ${money(emergency, currency)}. Your emergency allocation is ${data.allocation.emergency}%.`;
  }

  if (q.includes("month") || q.includes("income") || q.includes("expense")) {
    return `This month, your recorded income is ${money(income, currency)} and expenses are ${money(expenses, currency)}. The difference is ${money(income - expenses, currency)}.`;
  }

  if (q.includes("allocation") || q.includes("percentage")) {
    return `Your allocation is ${data.allocation.savings}% savings, ${data.allocation.spending}% spending and ${data.allocation.emergency}% emergency. Changes apply to future income only.`;
  }

  if (q.includes("hello") || q.includes("hi")) {
    return "Hello! I can help you understand your savings, spending, monthly income and budget allocation.";
  }

  return `Your overview: savings ${money(savings, currency)}, spending ${money(spending, currency)}, emergency fund ${money(emergency, currency)}. You can ask about savings, spending, monthly income or allocation.`;
}

function addChatMessage(message, sender) {
  const container = $("chatMessages");
  if (!container) return;

  const item = document.createElement("div");
  item.className = sender === "user"
    ? "chat-message user"
    : "chat-message assistant";

  item.textContent = message;
  container.appendChild(item);
  container.scrollTop = container.scrollHeight;
}

function askAssistant(question) {
  const cleanQuestion = question.trim();
  if (!cleanQuestion) return;

  addChatMessage(cleanQuestion, "user");
  addChatMessage(assistantReply(cleanQuestion), "assistant");
}

/* ==================== EVENT LISTENERS ==================== */

function setupTransactionEvents() {
  $("addIncomeTop")?.addEventListener("click", () => {
    openTransactionDialog("income");
  });

  $("addTransactionButton")?.addEventListener("click", () => {
    openTransactionDialog("expense");
  });

  $("withdrawSavingsButton")?.addEventListener("click", () => {
    openTransactionDialog("withdrawal");
  });

  $("closeTransactionDialog")?.addEventListener("click", closeTransactionDialog);
  $("cancelTransaction")?.addEventListener("click", closeTransactionDialog);

  $("transactionForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveTransaction(event.currentTarget);
  });

  $("transactionSearch")?.addEventListener("input", renderTransactions);
  $("transactionFilter")?.addEventListener("change", renderTransactions);
}

function setupGoalEvents() {
  $("addGoalButton")?.addEventListener("click", openGoalDialog);
  $("closeGoalDialog")?.addEventListener("click", closeGoalDialog);
  $("cancelGoal")?.addEventListener("click", closeGoalDialog);

  $("goalForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    createGoal(event.currentTarget);
  });
}

function setupSettingsEvents() {
  $("profileForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveProfile(event.currentTarget);
  });

  $("currencyForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveCurrencySettings(event.currentTarget);
  });

  $("allocationForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveAllocationSettings();
  });

  ["settingsSavings", "settingsSpending", "settingsEmergency"]
    .forEach((id) => {
      $(id)?.addEventListener("input", updateAllocationLabels);
    });

  $("saveAppearanceButton")?.addEventListener("click", saveAppearance);

  $("startingForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveStartingBalances(event.currentTarget);
  });

  $("exportButton")?.addEventListener("click", exportData);

  $("importFile")?.addEventListener("change", (event) => {
    importData(event.target.files?.[0]);
    event.target.value = "";
  });

  $("resetButton")?.addEventListener("click", resetData);
}

function setupJobEvents() {
  $("jobForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveJobSettings(event.currentTarget);
  });

  $("recordSalaryButton")?.addEventListener("click", recordSalary);
}

function setupAssistantEvents() {
  $("assistantForm")?.addEventListener("submit", (event) => {
    event.preventDefault();

    const input = $("assistantQuestion");
    if (!input) return;

    askAssistant(input.value);
    input.value = "";
  });

  document.querySelectorAll("[data-question]").forEach((button) => {
    button.addEventListener("click", () => {
      askAssistant(button.dataset.question || button.textContent);
    });
  });
}

function setupDynamicActions() {
  document.addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");
    const deleteGoalButton = event.target.closest("[data-delete-goal]");
    const contributeButton = event.target.closest("[data-contribute-goal]");

    if (editButton) {
      const transaction = data.transactions.find(
        (t) => t.id === editButton.dataset.edit
      );

      if (transaction) {
        openTransactionDialog(transaction.type, transaction);
      }
    }

    if (deleteButton) {
      deleteTransaction(deleteButton.dataset.delete);
    }

    if (deleteGoalButton) {
      deleteGoal(deleteGoalButton.dataset.deleteGoal);
    }

    if (contributeButton) {
      contributeToGoal(contributeButton.dataset.contributeGoal);
    }
  });
}

/* ==================== INITIALIZATION ==================== */

function renderAll() {
  renderDashboard();
  renderSettings();
}

function initializeApp() {
  applyTheme();

  setupNavigation();
  setupTransactionEvents();
  setupGoalEvents();
  setupSettingsEvents();
  setupJobEvents();
  setupAssistantEvents();
  setupDynamicActions();

  renderAll();

  console.log("MY FUTURE initialized successfully.");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp);
} else {
  initializeApp();
}
