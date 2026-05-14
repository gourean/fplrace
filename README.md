<div align="center">
  <img src="icon.svg" alt="FPL Race Icon" width="200">
  <h1>🏁 FPL Race </h1>
  <p>A simple interactive visualization tool for Fantasy Premier League (FPL). Watch your league's progress unfold in a dynamic, animated bar chart race.</p>
</div>


## ✨ Features

- **Dynamic Race Visualization**: Smooth, point-dependent rank-swapping animations using D3.js.
- **Deep League Analysis**: Process up to the top 300 teams in any classic FPL league.
- **Full Playback Control**: Play, pause, reset, and adjust animation speeds to your preference.
- **Manual Scrubbing**: Use the game week slider to jump to any point in the season.
- **Minimalistic UI/UX**: Clean, modern interface with dark mode aesthetics and responsive design for all devices.
- **Smart Data Fetching**: Optimized local proxy server to handle FPL API requests efficiently.

## 🛠️ Technology Stack

- **Frontend**: Vanilla JavaScript (ES6+), D3.js for data visualization.
- **Styling**: Modern CSS with CSS Variables and Flexbox/Grid.
- **Backend**: Node.js (Local proxy server for CORS and API batching).
- **Fonts**: Outfit (via Google Fonts).

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (Version 18 or higher recommended)

### Installation

1. Clone or download this repository.
2. Open your terminal in the project directory.
3. Install dependencies (if any):
   ```bash
   npm install
   ```

### Running Locally

To start the local server and proxy:

```bash
npm run dev
```

The application will be available at:
**[http://localhost:3000](http://localhost:3000)**

## 📖 How to Use

1. **Enter League ID**: Find your League ID from the URL when viewing your league on the official FPL website.
2. **Select Sample Size**: Choose how many teams from the league standings you want to process (Top 50 - Top 300).
3. **Retrieve Data**: Click the "Retrieve Data" button and wait for the progress bar to complete.
4. **Race!**: Use the playback buttons to start the animation. You can adjust the display limit and animation speed on the fly.

## ☕ Support

If you find this tool useful and would like to support its development, feel free to buy me a coffee!

[![Donate with PayPal](https://raw.githubusercontent.com/stefan-niedermann/paypal-donate-button/master/paypal-donate-button.png)](https://paypal.me/gourean)

---
*Note: This tool is not affiliated with the Premier League or Fantasy Premier League.*
