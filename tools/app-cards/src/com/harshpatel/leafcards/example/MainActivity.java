package com.harshpatel.leafcards.example;

import android.app.Activity;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** One button that adds to the count. The card in Leaf follows, because the app says there's something new. */
public class MainActivity extends Activity {
  private TextView count;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    count = new TextView(this);
    count.setTextSize(40);
    count.setGravity(Gravity.CENTER);
    Button add = new Button(this);
    add.setText("Add one");
    add.setOnClickListener(view -> {
      LeafCards.setCount(this, LeafCards.count(this) + 1);
      show();
    });
    LinearLayout page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setGravity(Gravity.CENTER);
    page.addView(count);
    page.addView(add, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
    setContentView(page);
  }

  @Override
  protected void onResume() {
    super.onResume();
    show();
  }

  private void show() {
    count.setText(String.valueOf(LeafCards.count(this)));
  }
}
