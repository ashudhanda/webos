// calc.js - simple calculator with 4x5 grid & keyboard input

const CalcApp = (function() {
  function open() {
    WM.createWindow({
      id: 'calc',
      title: 'Calculator',
      width: 320,
      height: 420,
      minWidth: 280,
      minHeight: 380,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="2" width="16" height="20" rx="2"></rect><line x1="8" y1="6" x2="16" y2="6"></line><line x1="16" y1="14" x2="16" y2="18"></line><path d="M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M8 18h.01M12 18h.01"></path></svg>',
      render: (bodyEl) => {
        initCalc(bodyEl);
      }
    });
  }

  function initCalc(container) {
    let currentInput = '0';
    let prevExpr = '';
    let resetOnNext = false;

    container.innerHTML = `
      <div class="calc-app" tabindex="0">
        <div class="calc-display">
          <div class="calc-expr"></div>
          <div class="calc-result" aria-live="polite">0</div>
        </div>
        <div class="calc-grid">
          <button class="calc-btn action" data-key="C" aria-label="Clear">C</button>
          <button class="calc-btn action" data-key="plusminus" aria-label="Toggle sign">&plusmn;</button>
          <button class="calc-btn action" data-key="%" aria-label="Percent">%</button>
          <button class="calc-btn op" data-key="/" aria-label="Divide">&divide;</button>

          <button class="calc-btn num" data-key="7">7</button>
          <button class="calc-btn num" data-key="8">8</button>
          <button class="calc-btn num" data-key="9">9</button>
          <button class="calc-btn op" data-key="*" aria-label="Multiply">&times;</button>

          <button class="calc-btn num" data-key="4">4</button>
          <button class="calc-btn num" data-key="5">5</button>
          <button class="calc-btn num" data-key="6">6</button>
          <button class="calc-btn op" data-key="-" aria-label="Subtract">&minus;</button>

          <button class="calc-btn num" data-key="1">1</button>
          <button class="calc-btn num" data-key="2">2</button>
          <button class="calc-btn num" data-key="3">3</button>
          <button class="calc-btn op" data-key="+" aria-label="Add">+</button>

          <button class="calc-btn num" data-key="0">0</button>
          <button class="calc-btn num" data-key=".">.</button>
          <button class="calc-btn action" data-key="backspace" aria-label="Backspace">&#9003;</button>
          <button class="calc-btn equals" data-key="=" aria-label="Equals">=</button>
        </div>
      </div>
    `;

    const appEl = container.querySelector('.calc-app');
    const exprEl = container.querySelector('.calc-expr');
    const resEl = container.querySelector('.calc-result');

    function updateDisplay() {
      exprEl.textContent = prevExpr;
      resEl.textContent = currentInput;
    }

    // handleInput: feeds one key through the input state machine.
    // currentInput holds the number being typed (or 'error'), prevExpr
    // holds the pending "operand operator" waiting for a second operand,
    // and resetOnNext means the next digit starts a fresh number instead
    // of appending (set right after an operator or equals).
    function handleInput(key) {
      if (key >= '0' && key <= '9') {
        if (currentInput === '0' || currentInput === 'error' || resetOnNext) {
          currentInput = key;
          resetOnNext = false;
        } else if (currentInput.replace(/[^0-9]/g, '').length < 16) {
          // Cap typed entry at 16 digits: past that the display overflows
          // its box and JS numbers cannot represent the extra digits
          // exactly anyway, so they only pretended to be precision.
          currentInput += key;
        }
      } else if (key === '.') {
        if (resetOnNext || currentInput === 'error') {
          currentInput = '0.';
          resetOnNext = false;
        } else if (!currentInput.includes('.') && !/[eE]/.test(currentInput)) {
          // No dot on exponent notation either: a tiny % result shows as
          // "1e-8", and "1e-8." is not a number the evaluator can parse.
          currentInput += '.';
        }
      } else if (['+', '-', '*', '/'].includes(key)) {
        if (currentInput === 'error') currentInput = '0';
        // Chaining: 2 + 3 + 4 must be 9, not 7. If a pending operation
        // already has its second operand typed (resetOnNext is false),
        // fold it first; a bare operator swap (pressed twice in a row)
        // just replaces the operator, as before.
        if (prevExpr && !resetOnNext) evaluate();
        prevExpr = currentInput + ' ' + (key === '*' ? '×' : key === '/' ? '÷' : key === '-' ? '−' : '+');
        resetOnNext = true;
      } else if (key === '=') {
        if (prevExpr && !resetOnNext) {
          evaluate();
        }
      } else if (key === 'C') {
        currentInput = '0';
        prevExpr = '';
        resetOnNext = false;
      } else if (key === 'plusminus') {
        if (currentInput !== '0' && currentInput !== 'error') {
          if (currentInput.startsWith('-')) {
            currentInput = currentInput.slice(1);
          } else {
            currentInput = '-' + currentInput;
          }
        }
      } else if (key === '%') {
        // parseFloat never throws on a string, so no try/catch is needed:
        // currentInput is numeric by construction, and a NaN would only
        // come from a non-numeric input, which the state machine never
        // produces.
        if (currentInput !== 'error') {
          currentInput = String(parseFloat(currentInput) / 100);
        }
      } else if (key === 'backspace') {
        if (currentInput === 'error' || resetOnNext) {
          currentInput = '0';
          resetOnNext = false;
        } else if (/[eE]/.test(currentInput)) {
          // Exponent results ("1e-8") can't be edited digit by digit:
          // slicing left "1e-", which the evaluator then rejected as
          // 'error' on the next operator. Clear it like an error value.
          currentInput = '0';
        } else if (currentInput.length > 1) {
          currentInput = currentInput.slice(0, -1);
          // "-5" backspaced to "-" is not a number: the display showed a
          // bare minus and a following "." built "-.", which the
          // evaluator rejects. Collapse a lone sign back to 0.
          if (currentInput === '-') currentInput = '0';
        } else {
          currentInput = '0';
        }
      }

      updateDisplay();
    }

    // evaluate: the expression on screen uses pretty unicode symbols
    // (× ÷ −) — swap them back to js operators, then whitelist the charset
    // so only numbers and operators ever reach Function. anything else
    // (or a non-finite result like 1/0) shows 'error' instead.
    function evaluate() {
      try {
        let expr = prevExpr + ' ' + currentInput;
        // sanitize symbols to valid js arithmetic
        expr = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');

        // Only allow safe characters. e/E are included because very
        // small or large results stringify in exponent notation
        // ("1e-7"); without them, chaining 1/10000000 + 1 hit 'error'
        // even though the expression on screen was perfectly valid.
        if (!/^[\d\.\s\+\-\*\/eE]+$/.test(expr)) {
          throw new Error('invalid characters');
        }

        // eval the sanitized arithmetic string
        const result = Function('"use strict"; return (' + expr + ')')();

        // isFinite is false for NaN and ±Infinity alike, so one check
        // covers both the 1/0 and the 0/0 cases.
        if (!isFinite(result)) {
          currentInput = 'error';
        } else if (Math.abs(result) < 1e7) {
          // Round off float noise (0.1 + 0.2) only where 8 decimal places
          // are representable. For huge results the multiply overflowed
          // to Infinity and the display showed that instead of the answer.
          currentInput = String(Math.round(result * 100000000) / 100000000);
        } else {
          currentInput = String(result);
        }
        prevExpr = '';
        resetOnNext = true;
      } catch (err) {
        currentInput = 'error';
        prevExpr = '';
        resetOnNext = true;
      }
    }

    container.querySelectorAll('.calc-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleInput(btn.getAttribute('data-key'));
      });
    });

    appEl.addEventListener('keydown', (e) => {
      if (e.key >= '0' && e.key <= '9' || e.key === '.') {
        handleInput(e.key);
      } else if (e.key === '+') {
        handleInput('+');
      } else if (e.key === '-') {
        handleInput('-');
      } else if (e.key === '*') {
        handleInput('*');
      } else if (e.key === '/') {
        e.preventDefault();
        handleInput('/');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleInput('=');
      } else if (e.key === 'Backspace') {
        handleInput('backspace');
      } else if (e.key === 'Escape') {
        handleInput('C');
      } else if (e.key === '%') {
        handleInput('%');
      }
    });

    setTimeout(() => appEl.focus(), 50);
  }

  return {
    open
  };
})();
