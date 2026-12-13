from scrapling.parser import Selector

from app.core.v8_extract import (
    _extract_value_from_element,
    _score_candidate_for_field,
    extract_structured_rows_from_html,
)


def test_books_toscrape_product_pod_extracts_clean_price() -> None:
    html = """<!doctype html>
    <html><body>
      <ol class="row">
        <li class="col-xs-6 col-sm-4 col-md-3 col-lg-3">
          <article class="product_pod">
            <p class="star-rating Three"></p>
            <h3>
              <a href="catalogue/a-light-in-the-attic_1000/index.html" title="A Light in the Attic">
                A Light in the ...
              </a>
            </h3>
            <div class="product_price">
              <p class="price_color">£51.77</p>
              <p class="instock availability">In stock</p>
              <button>Add to basket</button>
            </div>
          </article>
        </li>
        <li class="col-xs-6 col-sm-4 col-md-3 col-lg-3">
          <article class="product_pod">
            <p class="star-rating One"></p>
            <h3>
              <a href="catalogue/tipping-the-velvet_999/index.html" title="Tipping the Velvet">
                Tipping the Velvet
              </a>
            </h3>
            <div class="product_price">
              <p class="price_color">£53.74</p>
              <p class="instock availability">In stock</p>
              <button>Add to basket</button>
            </div>
          </article>
        </li>
      </ol>
    </body></html>"""

    rows = extract_structured_rows_from_html(
        html,
        "https://books.toscrape.com/",
        ["title", "price", "rating", "url"],
    )
    assert len(rows) == 2
    assert rows[0]["title"] == "A Light in the Attic"
    assert rows[0]["price"] == "£51.77"
    assert rows[0]["rating"] == "3/5"
    assert rows[0]["url"] == "https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html"

    assert rows[1]["title"] == "Tipping the Velvet"
    assert rows[1]["price"] == "£53.74"
    assert rows[1]["rating"] == "1/5"


def test_leaf_price_element_strictly_beats_wrapper_and_strips_noise() -> None:
    sel = Selector(
        """
        <div class="product_price">
          <p class="price_color">£51.77</p>
          <p class="instock availability">In stock</p>
          <button>Add to basket</button>
        </div>
        """
    )
    wrapper = sel.css("div.product_price")[0]
    leaf = sel.css("p.price_color")[0]

    wrapper_score, wrapper_val = _score_candidate_for_field(
        wrapper, "price", "price", "https://books.toscrape.com/"
    )
    leaf_score, leaf_val = _score_candidate_for_field(
        leaf, "price", "price", "https://books.toscrape.com/"
    )
    assert leaf_score > wrapper_score
    assert leaf_val == "£51.77"
    assert wrapper_val == "£51.77"

    fallback_sel = Selector("<div><p class='note'>Free</p><p class='empty'></p></div>")
    note_el = fallback_sel.css("p.note")[0]
    empty_el = fallback_sel.css("p.empty")[0]
    assert _extract_value_from_element(note_el, "price", "https://x.test") == "Free"
    assert _extract_value_from_element(empty_el, "price", "https://x.test") is None
